import {candidateSources,type ContentSource} from "./content-source";
import type { ExamTrack } from "./types";
import type { MockExamSession } from "./mock-exam-session";
import type { PracticeAttempt, PublishedPracticeQuestion } from "./practice-session";

export interface PrivateMockExamQuestionVersion extends PublishedPracticeQuestion {
  domainId: string;
  learningObjectiveId: string;
  prompt: string;
  estimatedSeconds: number;
  sources?:ContentSource[];
  options: { id: string; text: string }[];
}

export interface InvalidatedMockExamQuestion {
  questionId: string;
  version: number;
  reason: string;
}

export type MockExamAnswerStatus = "correct" | "incorrect" | "unanswered" | "invalidated";

export interface MockExamAnswerReview {
  questionId: string;
  questionVersion: number;
  domainId: string;
  chapterId: string;
  prompt: string;
  options: { id: string; text: string }[];
  selectedOptionId: string | null;
  correctOptionId: string | null;
  status: MockExamAnswerStatus;
  explanation: string;
  sources?:ContentSource[];
}

export interface MockExamBreakdown {
  id: string;
  title: string;
  total: number;
  answered: number;
  correct: number;
  unanswered: number;
  accuracyPercent: number;
}

export interface MockExamGradingResult {
  sessionId: string;
  track: ExamTrack;
  policyId: string;
  policyVersion: string;
  status: "submitted" | "expired";
  finalizedAt: string;
  totalQuestions: number;
  scoredQuestions: number;
  invalidatedQuestions: number;
  answeredQuestions: number;
  correctAnswers: number;
  unansweredQuestions: number;
  accuracyPercent: number;
  parts: MockExamBreakdown[];
  domains: MockExamBreakdown[];
  chapters: MockExamBreakdown[];
  answers: MockExamAnswerReview[];
  /** Only answered, non-invalidated responses become learning evidence. */
  learningAttempts: PracticeAttempt[];
}

function timestamp(value: string, field: string): number {
  if (typeof value !== "string") throw new Error(`${field} must be a valid ISO timestamp`);
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString() !== value) {
    throw new Error(`${field} must be a valid ISO timestamp`);
  }
  return parsed;
}

function assertPrivateQuestion(question: PrivateMockExamQuestionVersion, track: ExamTrack): void {
  if (!question || typeof question !== "object"
    || typeof question.id !== "string" || !question.id.trim() || question.id !== question.id.trim()
    || !Number.isInteger(question.version) || question.version < 1
    || question.track !== track
    || !["published", "suspended", "archived"].includes(question.status)
    || typeof question.domainId !== "string" || !question.domainId.trim() || question.domainId !== question.domainId.trim()
    || typeof question.chapterId !== "string" || !question.chapterId.trim() || question.chapterId !== question.chapterId.trim()
    || typeof question.learningObjectiveId !== "string" || !question.learningObjectiveId.trim()
    || typeof question.prompt !== "string" || !question.prompt.trim()
    || typeof question.explanation !== "string" || !question.explanation.trim()
    || ![1, 2, 3, 4].includes(question.difficulty)
    || !Number.isInteger(question.estimatedSeconds) || question.estimatedSeconds < 10 || question.estimatedSeconds > 3600
    || !Array.isArray(question.options) || question.options.length !== 4
    || question.options.some(option => !option || typeof option.id !== "string" || !option.id.trim()
      || option.id !== option.id.trim() || typeof option.text !== "string" || !option.text.trim())
    || new Set(question.options.map(option => option.id)).size !== 4
    || !question.options.some(option => option.id === question.correctOptionId)) {
    throw new Error(`Private question version ${question?.id ?? "unknown"} is invalid`);
  }
}

function sameOptions(
  candidate: { id: string; text: string }[],
  authoritative: { id: string; text: string }[]
): boolean {
  return candidate.length === authoritative.length
    && candidate.every((option, index) =>
      option.id === authoritative[index].id && option.text === authoritative[index].text);
}

interface MutableBreakdown {
  id: string;
  title: string;
  total: number;
  answered: number;
  correct: number;
  unanswered: number;
}

function addBreakdown(map: Map<string, MutableBreakdown>, id: string, title: string, status: MockExamAnswerStatus): void {
  const item = map.get(id) ?? { id, title, total: 0, answered: 0, correct: 0, unanswered: 0 };
  if (status !== "invalidated") {
    item.total += 1;
    if (status !== "unanswered") item.answered += 1;
    if (status === "correct") item.correct += 1;
    if (status === "unanswered") item.unanswered += 1;
  }
  map.set(id, item);
}

function finalizeBreakdowns(map: Map<string, MutableBreakdown>): MockExamBreakdown[] {
  return [...map.values()].map(item => ({
    ...item,
    accuracyPercent: item.total === 0 ? 0 : Math.round(item.correct / item.total * 100)
  })).sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Grades a finalized exam against exact private question versions.
 * Call only on the server after authenticating the candidate and loading the issued
 * version snapshots from trusted storage. Never expose this function's private inputs
 * or its result before finalization.
 */
export function gradeMockExamSession(input: {
  session: MockExamSession;
  privateQuestionVersions: PrivateMockExamQuestionVersion[];
  invalidatedQuestions?: InvalidatedMockExamQuestion[];
}): MockExamGradingResult {
  const { session } = input;
  if (!session || (session.status !== "submitted" && session.status !== "expired")) {
    throw new Error("Only a finalized mock exam can be corrected");
  }
  if (session.track !== "external-classic" && session.track !== "external-spv") {
    throw new Error("Unsupported exam track");
  }
  if (!Array.isArray(session.parts) || session.parts.length === 0
    || !session.answers || typeof session.answers !== "object" || Array.isArray(session.answers)) {
    throw new Error("Mock exam session is malformed");
  }
  const startedAt = timestamp(session.startedAt, "startedAt");
  const totalDurationSeconds = session.parts.reduce((sum, part) => {
    if (!part || !Number.isInteger(part.durationMinutes) || part.durationMinutes < 1
      || !Array.isArray(part.questions) || part.questions.length === 0) {
      throw new Error("Mock exam contains an invalid part");
    }
    return sum + part.durationMinutes * 60;
  }, 0);
  const deadline = startedAt + totalDurationSeconds * 1000;
  let finalizedAt: string;
  if (session.status === "submitted") {
    if (!session.submittedAt) throw new Error("Submitted exam must have a submission timestamp");
    const submitted = timestamp(session.submittedAt, "submittedAt");
    if (submitted < startedAt || submitted >= deadline) {
      throw new Error("Submission timestamp is outside the permitted exam window");
    }
    finalizedAt = session.submittedAt;
  } else {
    if (session.submittedAt !== undefined) throw new Error("Expired exam cannot have an early submission timestamp");
    finalizedAt = new Date(deadline).toISOString();
  }

  if (!Array.isArray(input.privateQuestionVersions)) throw new Error("Private question versions are required");
  const privateByVersion = new Map<string, PrivateMockExamQuestionVersion>();
  for (const question of input.privateQuestionVersions) {
    assertPrivateQuestion(question, session.track);
    const key = `${question.id}@${question.version}`;
    if (privateByVersion.has(key)) throw new Error(`Duplicate private question version: ${key}`);
    privateByVersion.set(key, question);
  }

  const invalidated = new Map<string, string>();
  for (const item of input.invalidatedQuestions ?? []) {
    if (!item || typeof item.questionId !== "string" || !item.questionId.trim()
      || !Number.isInteger(item.version) || item.version < 1
      || typeof item.reason !== "string" || !item.reason.trim()) {
      throw new Error("Invalidated question entries require an ID, version and reason");
    }
    const key = `${item.questionId}@${item.version}`;
    if (invalidated.has(key)) throw new Error(`Duplicate invalidation entry: ${key}`);
    invalidated.set(key, item.reason.trim());
  }

  const sessionQuestions = new Map<string, { question: (typeof session.parts)[number]["questions"][number]; partId: string; partTitle: string }>();
  for (const part of session.parts) {
    if (typeof part.id !== "string" || !part.id.trim() || typeof part.title !== "string" || !part.title.trim()) {
      throw new Error("Mock exam part metadata is invalid");
    }
    for (const question of part.questions) {
      const key = `${question.id}@${question.version}`;
      if (sessionQuestions.has(key) || [...sessionQuestions.values()].some(entry => entry.question.id === question.id)) {
        throw new Error("A question cannot appear more than once in a mock exam");
      }
      const authoritative = privateByVersion.get(key);
      if (!authoritative) throw new Error(`Missing exact private question version: ${key}`);
      if (question.track !== session.track || authoritative.track !== session.track
        || question.domainId !== authoritative.domainId || question.chapterId !== authoritative.chapterId
        || question.learningObjectiveId !== authoritative.learningObjectiveId
        || question.prompt !== authoritative.prompt || question.difficulty !== authoritative.difficulty
        || question.estimatedSeconds !== authoritative.estimatedSeconds
        || !sameOptions(question.options, authoritative.options)) {
        throw new Error(`Issued question snapshot does not match private version: ${key}`);
      }
      sessionQuestions.set(key, { question, partId: part.id, partTitle: part.title });
    }
  }

  const questionIds = new Set([...sessionQuestions.values()].map(entry => entry.question.id));
  for (const questionId of Object.keys(session.answers)) {
    if (!questionIds.has(questionId)) throw new Error(`Answer references a question outside the exam: ${questionId}`);
    const entry = [...sessionQuestions.values()].find(item => item.question.id === questionId);
    if (!entry?.question.options.some(option => option.id === session.answers[questionId])) {
      throw new Error(`Answer contains an unknown option for question ${questionId}`);
    }
  }

  const partBreakdowns = new Map<string, MutableBreakdown>();
  const domainBreakdowns = new Map<string, MutableBreakdown>();
  const chapterBreakdowns = new Map<string, MutableBreakdown>();
  const answers: MockExamAnswerReview[] = [];
  const learningAttempts: PracticeAttempt[] = [];
  let scoredQuestions = 0;
  let answeredQuestions = 0;
  let correctAnswers = 0;
  let unansweredQuestions = 0;
  let invalidatedQuestions = 0;

  for (const part of session.parts) {
    for (const candidate of part.questions) {
      const key = `${candidate.id}@${candidate.version}`;
      const authoritative = privateByVersion.get(key)!;
      const invalidationReason = invalidated.get(key);
      const selectedOptionId = session.answers[candidate.id] ?? null;
      let status: MockExamAnswerStatus;
      let correctOptionId: string | null;
      let explanation: string;
      if (invalidationReason) {
        status = "invalidated";
        correctOptionId = null;
        explanation = `Question neutralisée : ${invalidationReason}`;
        invalidatedQuestions += 1;
        if (selectedOptionId !== null) answeredQuestions += 1;
      } else {
        correctOptionId = authoritative.correctOptionId;
        if (selectedOptionId === null) {
          status = "unanswered";
          explanation = `Aucune réponse enregistrée. ${authoritative.explanation}`;
          unansweredQuestions += 1;
        } else {
          status = selectedOptionId === authoritative.correctOptionId ? "correct" : "incorrect";
          explanation = authoritative.explanation;
          answeredQuestions += 1;
          if (status === "correct") correctAnswers += 1;
          learningAttempts.push({
            id: `exam:${session.id}:${candidate.id}`,
            questionId: candidate.id,
            questionVersion: candidate.version,
            track: session.track,
            chapterId: candidate.chapterId,
            difficulty: candidate.difficulty,
            sessionId: session.id,
            selectedOptionId,
            correct: status === "correct",
            answeredAt: finalizedAt
          });
        }
        scoredQuestions += 1;
      }

      const review: MockExamAnswerReview = {
        questionId: candidate.id,
        questionVersion: candidate.version,
        domainId: candidate.domainId,
        chapterId: candidate.chapterId,
        prompt: candidate.prompt,
        options: candidate.options.map(option => ({ ...option })),
        selectedOptionId,
        correctOptionId,
        status,
        explanation,
        ...(invalidationReason||!authoritative.sources?{}:{sources:candidateSources(authoritative.sources)})
      };
      answers.push(review);
      addBreakdown(partBreakdowns, part.id, part.title, status);
      addBreakdown(domainBreakdowns, candidate.domainId, candidate.domainId, status);
      addBreakdown(chapterBreakdowns, candidate.chapterId, candidate.chapterId, status);
    }
  }

  for (const [key, reason] of invalidated) {
    if (!sessionQuestions.has(key)) throw new Error(`Invalidation references a question outside the exam: ${key} (${reason})`);
  }

  return {
    sessionId: session.id,
    track: session.track,
    policyId: session.policyId,
    policyVersion: session.policyVersion,
    status: session.status,
    finalizedAt,
    totalQuestions: answers.length,
    scoredQuestions,
    invalidatedQuestions,
    answeredQuestions,
    correctAnswers,
    unansweredQuestions,
    accuracyPercent: scoredQuestions === 0 ? 0 : Math.round(correctAnswers / scoredQuestions * 100),
    parts: finalizeBreakdowns(partBreakdowns),
    domains: finalizeBreakdowns(domainBreakdowns),
    chapters: finalizeBreakdowns(chapterBreakdowns),
    answers,
    learningAttempts
  };
}
