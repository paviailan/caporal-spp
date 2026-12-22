import { assessChapterMastery, type ChapterAssessment, type LearningAttempt, type LearningErrorCategory } from "./assessment";
import type { PracticeAttempt } from "./practice-session";
import type { ExamTrack } from "./types";

export interface ChapterImportance { chapterId: string; importance: 1 | 2 | 3 | 4 | 5 }
export interface PracticeSessionSummary { sessionId: string; date: string; total: number; correct: number; accuracyPercent: number }
export type ProgressTrend = "improving" | "stable" | "declining" | "insufficient-data";
export interface PracticeHistoryEntry extends LearningAttempt { chapterId: string; questionVersion: number; selectedOptionId: string }
export interface LearningObjectiveDefinition {
  objectiveId: string;
  chapterId: string;
  title: string;
}
export interface LearningObjectiveAssessment extends LearningObjectiveDefinition {
  status: "not-evaluated" | "needs-work" | "developing" | "consolidated";
  confidence: "low" | "medium" | "high";
  validAttemptCount: number;
  distinctQuestionCount: number;
  accuracyPercent: number;
  lastPracticedOn: string | null;
}
export interface LearningProgress {
  track: ExamTrack;
  totalAttempts: number;
  correctAttempts: number;
  accuracyPercent: number;
  chapterAssessments: ChapterAssessment[];
  objectiveAssessments: LearningObjectiveAssessment[];
  sessions: PracticeSessionSummary[];
  trend: ProgressTrend;
  errorCounts: Record<LearningErrorCategory, number>;
  history: PracticeHistoryEntry[];
}

const ERROR_CATEGORIES: LearningErrorCategory[] = [
  "knowledge-gap", "confusion", "calculation", "misreading", "reasoning", "rushed"
];

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(value + "T00:00:00.000Z");
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
}

function validTimestamp(value: string): boolean {
  if (typeof value !== "string") return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
}

function trendOf(sessions: PracticeSessionSummary[]): ProgressTrend {
  if (sessions.length < 6) return "insufficient-data";
  const average = (items: PracticeSessionSummary[]) =>
    items.reduce((sum, item) => sum + item.accuracyPercent, 0) / items.length;
  const difference = average(sessions.slice(-3)) - average(sessions.slice(-6, -3));
  return difference >= 5 ? "improving" : difference <= -5 ? "declining" : "stable";
}

function assertAttempt(attempt: PracticeAttempt, track: ExamTrack, today: string): void {
  if (!attempt || typeof attempt !== "object") throw new Error("Every attempt must be an object");
  if (attempt.track !== track) throw new Error("Attempt belongs to a different exam track");
  for (const [field, value] of [["id", attempt.id], ["questionId", attempt.questionId],
    ["chapterId", attempt.chapterId], ["sessionId", attempt.sessionId],
    ["selectedOptionId", attempt.selectedOptionId]] as const) {
    if (typeof value !== "string" || !value.trim() || value !== value.trim()) {
      throw new Error(`${field} must be non-empty and trimmed`);
    }
  }
  if (!Number.isInteger(attempt.questionVersion) || attempt.questionVersion < 1) {
    throw new Error("Question version must be a positive integer");
  }
  if (typeof attempt.correct !== "boolean") throw new Error("Attempt correctness must be boolean");
  if (![1, 2, 3, 4].includes(attempt.difficulty)) throw new Error("Attempt difficulty must be between 1 and 4");
  if (!validTimestamp(attempt.answeredAt)) throw new Error(`Invalid ISO timestamp for attempt ${attempt.id}`);
  const date = attempt.answeredAt.slice(0, 10);
  if (date > today) throw new Error(`Attempt ${attempt.id} cannot be in the future`);
  if (attempt.errorCategory !== undefined) {
    if (!ERROR_CATEGORIES.includes(attempt.errorCategory)) throw new Error("Unsupported error category");
    if (attempt.correct) throw new Error("A correct attempt cannot have an error category");
  }
  if (attempt.invalidated !== undefined && typeof attempt.invalidated !== "boolean") {
    throw new Error("invalidated must be boolean when provided");
  }
  if (attempt.technicalInterruption !== undefined && typeof attempt.technicalInterruption !== "boolean") {
    throw new Error("technicalInterruption must be boolean when provided");
  }
}

export function buildLearningProgress(
  track: ExamTrack,
  attempts: PracticeAttempt[],
  chapters: ChapterImportance[],
  today: string,
  objectives: LearningObjectiveDefinition[] = []
): LearningProgress {
  if (track !== "external-classic" && track !== "external-spv") throw new Error("Unsupported exam track");
  if (!validDate(today)) throw new Error("today must be a real YYYY-MM-DD date");
  if (!Array.isArray(attempts) || !Array.isArray(chapters)) throw new Error("Attempts and chapters must be arrays");

  const chapterMap = new Map<string, ChapterImportance>();
  for (const chapter of chapters) {
    if (!chapter || typeof chapter.chapterId !== "string" || !chapter.chapterId.trim()
      || chapter.chapterId !== chapter.chapterId.trim() || chapterMap.has(chapter.chapterId)) {
      throw new Error("Chapter IDs must be unique, non-empty and trimmed");
    }
    if (![1, 2, 3, 4, 5].includes(chapter.importance)) throw new Error("Chapter importance must be between 1 and 5");
    chapterMap.set(chapter.chapterId, chapter);
  }

  const objectiveMap = new Map<string, LearningObjectiveDefinition>();
  for (const objective of objectives) {
    if (!objective || typeof objective.objectiveId !== "string" || !objective.objectiveId.trim()
      || objective.objectiveId !== objective.objectiveId.trim() || objectiveMap.has(objective.objectiveId)) {
      throw new Error("Learning objective IDs must be unique, non-empty and trimmed");
    }
    if (!chapterMap.has(objective.chapterId)) throw new Error(`Unknown chapter ${objective.chapterId} for learning objective`);
    if (typeof objective.title !== "string" || !objective.title.trim()) throw new Error("Learning objective title must be non-empty");
    objectiveMap.set(objective.objectiveId, objective);
  }

  const attemptIds = new Set<string>();
  const sessionDates = new Map<string, string>();
  const attemptsByChapter = new Map<string, LearningAttempt[]>();
  const validAttemptsBySession = new Map<string, PracticeAttempt[]>();
  const errorCounts: Record<LearningErrorCategory, number> = {
    "knowledge-gap": 0, confusion: 0, calculation: 0, misreading: 0, reasoning: 0, rushed: 0
  };

  for (const attempt of attempts) {
    assertAttempt(attempt, track, today);
    if (attemptIds.has(attempt.id)) throw new Error("Attempt IDs must be unique, non-empty and trimmed");
    attemptIds.add(attempt.id);
    if (!chapterMap.has(attempt.chapterId)) throw new Error(`Unknown chapter ${attempt.chapterId} for this progress report`);
    if (attempt.learningObjectiveId !== undefined) {
      const objective = objectiveMap.get(attempt.learningObjectiveId);
      if (objectives.length && (!objective || objective.chapterId !== attempt.chapterId)) {
        throw new Error(`Unknown or mismatched learning objective ${attempt.learningObjectiveId}`);
      }
    }

    const date = attempt.answeredAt.slice(0, 10);
    const previousDate = sessionDates.get(attempt.sessionId);
    if (previousDate && previousDate !== date) throw new Error(`Session ${attempt.sessionId} cannot span multiple dates`);
    sessionDates.set(attempt.sessionId, date);

    const learningAttempt: LearningAttempt = {
      track, id: attempt.id, questionId: attempt.questionId, sessionId: attempt.sessionId,
      date, correct: attempt.correct, difficulty: attempt.difficulty,
      ...(attempt.errorCategory ? { errorCategory: attempt.errorCategory } : {}),
      ...(attempt.invalidated ? { invalidated: true } : {}),
      ...(attempt.technicalInterruption ? { technicalInterruption: true } : {})
    };
    const chapterAttempts = attemptsByChapter.get(attempt.chapterId) ?? [];
    chapterAttempts.push(learningAttempt);
    attemptsByChapter.set(attempt.chapterId, chapterAttempts);

    // Keep every attempt in history, but only valid answers influence statistics and trends.
    if (!attempt.invalidated && !attempt.technicalInterruption) {
      const sessionAttempts = validAttemptsBySession.get(attempt.sessionId) ?? [];
      sessionAttempts.push(attempt);
      validAttemptsBySession.set(attempt.sessionId, sessionAttempts);
      if (!attempt.correct && attempt.errorCategory) errorCounts[attempt.errorCategory]++;
    }
  }

  const chapterAssessments = [...chapterMap.values()]
    .map(chapter => assessChapterMastery({
      track, chapterId: chapter.chapterId, importance: chapter.importance,
      attempts: attemptsByChapter.get(chapter.chapterId) ?? []
    }, today))
    .sort((a, b) => b.priorityScore - a.priorityScore || a.chapterId.localeCompare(b.chapterId));

  const sessions = [...validAttemptsBySession.entries()].map(([sessionId, sessionAttempts]) => {
    const total = sessionAttempts.length;
    const correct = sessionAttempts.filter(attempt => attempt.correct).length;
    return {
      sessionId, date: sessionAttempts[0].answeredAt.slice(0, 10), total, correct,
      accuracyPercent: Math.round(correct / total * 100)
    };
  }).sort((a, b) => a.date.localeCompare(b.date) || a.sessionId.localeCompare(b.sessionId));

  const validAttempts = attempts.filter(attempt => !attempt.invalidated && !attempt.technicalInterruption);
  const correctAttempts = validAttempts.filter(attempt => attempt.correct).length;
  const history: PracticeHistoryEntry[] = attempts.map(attempt => ({
    track, id: attempt.id, questionId: attempt.questionId, chapterId: attempt.chapterId, questionVersion: attempt.questionVersion,
    selectedOptionId: attempt.selectedOptionId, sessionId: attempt.sessionId,
    date: attempt.answeredAt.slice(0, 10), correct: attempt.correct, difficulty: attempt.difficulty,
    ...(attempt.errorCategory ? { errorCategory: attempt.errorCategory } : {}),
    ...(attempt.invalidated ? { invalidated: true } : {}),
    ...(attempt.technicalInterruption ? { technicalInterruption: true } : {})
  })).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  const objectiveAssessments: LearningObjectiveAssessment[] = objectives.map(objective => {
    const evidence = validAttempts.filter(attempt => attempt.learningObjectiveId === objective.objectiveId);
    const validAttemptCount = evidence.length;
    const correctCount = evidence.filter(attempt => attempt.correct).length;
    const accuracyPercent = validAttemptCount ? Math.round(correctCount / validAttemptCount * 100) : 0;
    const distinctQuestionCount = new Set(evidence.map(attempt => attempt.questionId)).size;
    const sessionCount = new Set(evidence.map(attempt => attempt.sessionId)).size;
    const confidence: LearningObjectiveAssessment["confidence"] =
      validAttemptCount >= 6 && distinctQuestionCount >= 5 && sessionCount >= 2 ? "high"
        : validAttemptCount >= 3 && distinctQuestionCount >= 3 ? "medium" : "low";
    const status: LearningObjectiveAssessment["status"] = validAttemptCount === 0 ? "not-evaluated"
      : validAttemptCount >= 5 && distinctQuestionCount >= 4 && sessionCount >= 2 && accuracyPercent >= 80
        ? "consolidated"
        : validAttemptCount >= 2 && accuracyPercent < 60 ? "needs-work" : "developing";
    return {
      ...objective, status, confidence, validAttemptCount, distinctQuestionCount, accuracyPercent,
      lastPracticedOn: evidence.reduce<string | null>((latest, attempt) => { const date = attempt.answeredAt.slice(0, 10); return latest === null || date > latest ? date : latest; }, null)
    };
  }).sort((a, b) => {
    const rank = { "needs-work": 0, developing: 1, consolidated: 2, "not-evaluated": 3 };
    return rank[a.status] - rank[b.status] || a.accuracyPercent - b.accuracyPercent || a.objectiveId.localeCompare(b.objectiveId);
  });

  return {
    track, totalAttempts: validAttempts.length, correctAttempts,
    accuracyPercent: validAttempts.length ? Math.round(correctAttempts / validAttempts.length * 100) : 0,
    chapterAssessments, objectiveAssessments, sessions, trend: trendOf(sessions), errorCounts, history
  };
}
