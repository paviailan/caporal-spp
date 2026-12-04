import type { ChapterAssessment } from "./assessment";
import { assertBankQuestionValid, type BankQuestion } from "./question-bank";
import { getTrackPedagogicalCatalog } from "./catalog";
import type { ExamTrack } from "./types";

export interface QuestionSelectionRequest {
  track: ExamTrack;
  count: number;
  seed: string;
  domainId?: string;
  chapterId?: string;
  minDifficulty?: 1 | 2 | 3 | 4;
  maxDifficulty?: 1 | 2 | 3 | 4;
  excludedQuestionIds?: string[];
  assessments?: ChapterAssessment[];
}

/** Candidate-facing data. Deliberately excludes answer keys, explanations and editorial sources. */
export interface CandidatePracticeQuestion {
  id: string;
  version: number;
  track: ExamTrack;
  domainId: string;
  chapterId: string;
  learningObjectiveId: string;
  prompt: string;
  options: { id: string; text: string }[];
  difficulty: 1 | 2 | 3 | 4;
  estimatedSeconds: number;
}

export interface QuestionSelectionResult {
  questions: CandidatePracticeQuestion[];
  requestedCount: number;
  availableCount: number;
  shortfall: number;
}

function hash(value: string): number {
  let result = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

function assertRequest(request: QuestionSelectionRequest): void {
  if (!request || (request.track !== "external-classic" && request.track !== "external-spv")) {
    throw new Error("A supported exam track is required");
  }
  if (!Number.isInteger(request.count) || request.count < 1 || request.count > 100) {
    throw new Error("count must be an integer between 1 and 100");
  }
  if (typeof request.seed !== "string" || !request.seed.trim() || request.seed !== request.seed.trim()) {
    throw new Error("seed must be non-empty and trimmed");
  }
  if (request.minDifficulty !== undefined && ![1, 2, 3, 4].includes(request.minDifficulty)) {
    throw new Error("minDifficulty must be between 1 and 4");
  }
  if (request.maxDifficulty !== undefined && ![1, 2, 3, 4].includes(request.maxDifficulty)) {
    throw new Error("maxDifficulty must be between 1 and 4");
  }
  if ((request.minDifficulty ?? 1) > (request.maxDifficulty ?? 4)) {
    throw new Error("minDifficulty cannot exceed maxDifficulty");
  }
  for (const [field, value] of [["domainId", request.domainId], ["chapterId", request.chapterId]] as const) {
    if (value !== undefined && (!value.trim() || value !== value.trim())) {
      throw new Error(`${field} must be non-empty and trimmed`);
    }
  }
  if (request.excludedQuestionIds !== undefined) {
    if (!Array.isArray(request.excludedQuestionIds)) throw new Error("excludedQuestionIds must be an array");
    const ids = new Set<string>();
    for (const id of request.excludedQuestionIds) {
      if (!id.trim() || id !== id.trim() || ids.has(id)) throw new Error("excludedQuestionIds must be unique, non-empty and trimmed");
      ids.add(id);
    }
  }
  if (request.assessments !== undefined) {
    if (!Array.isArray(request.assessments)) throw new Error("assessments must be an array");
    const chapterIds = new Set<string>();
    for (const assessment of request.assessments) {
      if (assessment.track !== request.track) throw new Error("Assessment belongs to a different exam track");
      if (!assessment.chapterId.trim() || assessment.chapterId !== assessment.chapterId.trim()
        || chapterIds.has(assessment.chapterId)) throw new Error("Assessment chapter IDs must be unique, non-empty and trimmed");
      if (!Number.isFinite(assessment.priorityScore) || assessment.priorityScore < 0
        || !Number.isFinite(assessment.masteryPercent) || assessment.masteryPercent < 0 || assessment.masteryPercent > 100) {
        throw new Error("Assessment priority and mastery values are invalid");
      }
      chapterIds.add(assessment.chapterId);
    }
  }
}

/**
 * Builds a deterministic QCM series for one competition path.
 * This is a domain function: production callers must load bank records on the server.
 */
export function selectPracticeQuestions(
  bank: BankQuestion[],
  request: QuestionSelectionRequest
): QuestionSelectionResult {
  assertRequest(request);
  if (!Array.isArray(bank)) throw new Error("Question bank must be an array");
  const bankIds = new Set<string>();
  for (const question of bank) {
    if (!question || typeof question.id !== "string" || !question.id.trim()) {
      throw new Error("Every bank question must have a non-empty ID");
    }
    if (bankIds.has(question.id)) throw new Error(`Duplicate bank question ID: ${question.id}`);
    bankIds.add(question.id);
  }

  const excluded = new Set(request.excludedQuestionIds ?? []);
  const catalog = getTrackPedagogicalCatalog(request.track);
  const assessmentByChapter = new Map((request.assessments ?? []).map((item) => [item.chapterId, item]));
  const eligible = bank.filter((question) =>
    question.track === request.track
    && question.status === "published"
    && !excluded.has(question.id)
    && (request.domainId === undefined || question.domainId === request.domainId)
    && (request.chapterId === undefined || question.chapterId === request.chapterId)
  );

  for (const question of eligible) assertBankQuestionValid(question, catalog);
  const candidates = eligible
    .map((question) => {
      const version = question.versions.find((item) => item.version === question.currentVersion);
      if (!version) throw new Error(`Question ${question.id} has no current version`);
      return { question, version };
    })
    .filter(({ version }) =>
      version.difficulty >= (request.minDifficulty ?? 1)
      && version.difficulty <= (request.maxDifficulty ?? 4)
    );

  const selected: typeof candidates = [];
  const selectedPerChapter = new Map<string, number>();
  const targetDifficulty = [2, 3, 2, 3, 1, 4];

  while (selected.length < request.count && selected.length < candidates.length) {
    const nextIndex = candidates.reduce((bestIndex, candidate, index) => {
      if (selected.some((item) => item.question.id === candidate.question.id)) return bestIndex;
      const assessment = assessmentByChapter.get(candidate.question.chapterId);
      const chapterPriority = assessment?.priorityScore ?? 0;
      const chapterLoad = selectedPerChapter.get(candidate.question.chapterId) ?? 0;
      const difficultyTarget = targetDifficulty[selected.length % targetDifficulty.length];
      const difficultyFit = 4 - Math.abs(candidate.version.difficulty - difficultyTarget);
      const tieBreak = hash(`${request.seed}:${candidate.question.id}`) / 0xffffffff;
      const score = chapterPriority * 10 - chapterLoad * 250 + difficultyFit * 2 + tieBreak;
      if (bestIndex < 0) return index;
      const best = candidates[bestIndex];
      const bestAssessment = assessmentByChapter.get(best.question.chapterId);
      const bestLoad = selectedPerChapter.get(best.question.chapterId) ?? 0;
      const bestFit = 4 - Math.abs(best.version.difficulty - difficultyTarget);
      const bestTie = hash(`${request.seed}:${best.question.id}`) / 0xffffffff;
      const bestScore = (bestAssessment?.priorityScore ?? 0) * 10 - bestLoad * 250 + bestFit * 2 + bestTie;
      return score > bestScore ? index : bestIndex;
    }, -1);
    if (nextIndex < 0) break;
    const [chosen] = candidates.splice(nextIndex, 1);
    selected.push(chosen);
    selectedPerChapter.set(chosen.question.chapterId, (selectedPerChapter.get(chosen.question.chapterId) ?? 0) + 1);
  }

  const questions = selected.map(({ question, version }) => ({
    id: question.id,
    version: version.version,
    track: question.track,
    domainId: question.domainId,
    chapterId: question.chapterId,
    learningObjectiveId: question.learningObjectiveId,
    prompt: version.prompt,
    options: version.options.map((option) => ({ id: option.id, text: option.text })),
    difficulty: version.difficulty,
    estimatedSeconds: version.estimatedSeconds
  }));

  return {
    questions,
    requestedCount: request.count,
    availableCount: candidates.length + selected.length,
    shortfall: request.count - questions.length
  };
}
