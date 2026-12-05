import {
  assertBankQuestionValid,
  type BankQuestion,
  type QuestionVersion
} from "./question-bank";
import type { TrackPedagogicalCatalog } from "./catalog";
import type { ExamTrack } from "./types";
import type { LearningErrorCategory } from "./assessment";

export interface CandidateQuestionView {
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

/**
 * Server-side proof that this exact question version was issued to this session.
 * Never return this record to the candidate or accept it from a browser request.
 */
export interface IssuedQuestionRecord {
  questionId: string;
  questionVersion: number;
  track: ExamTrack;
  chapterId: string;
  sessionId: string;
  issuedAt: string;
}

export interface CandidateQuestionDelivery {
  question: CandidateQuestionView;
  issuance: IssuedQuestionRecord;
}

export interface CandidateAnswerResult {
  attempt: {
    id: string;
    questionId: string;
    questionVersion: number;
    track: ExamTrack;
    chapterId: string;
    sessionId: string;
    selectedOptionId: string;
    correct: boolean;
    answeredAt: string;
    errorCategory?: LearningErrorCategory;
  };
  correction: {
    selectedOptionId: string;
    correctOptionId: string;
    correct: boolean;
    explanation: string;
  };
}

const ERROR_CATEGORIES: LearningErrorCategory[] = [
  "knowledge-gap", "confusion", "calculation", "misreading", "reasoning", "rushed"
];

function assertIsoTimestamp(value: string, field: string): number {
  if (typeof value !== "string") throw new Error(`${field} must be a valid ISO timestamp`);
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== value) {
    throw new Error(`${field} must be a valid ISO timestamp`);
  }
  return timestamp;
}

/**
 * Builds the only question payload that may be sent to a candidate.
 * Correct answer, explanation, source references and editorial reviews are omitted.
 */
export function createCandidateQuestionDelivery(
  question: BankQuestion,
  catalog: TrackPedagogicalCatalog,
  input: { sessionId: string; issuedAt: string }
): CandidateQuestionDelivery {
  assertBankQuestionValid(question, catalog);
  if (question.status !== "published") {
    throw new Error("Only currently published questions can be issued to candidates");
  }
  if (typeof input.sessionId !== "string" || !input.sessionId.trim()
    || input.sessionId !== input.sessionId.trim()) {
    throw new Error("A valid server-side session ID is required");
  }
  assertIsoTimestamp(input.issuedAt, "issuedAt");
  const version = question.versions.find((item) => item.version === question.currentVersion);
  if (!version) throw new Error("Current published question version is missing");

  const view: CandidateQuestionView = {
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
  };

  const issuance: IssuedQuestionRecord = {
    questionId: question.id,
    questionVersion: version.version,
    track: question.track,
    chapterId: question.chapterId,
    sessionId: input.sessionId,
    issuedAt: input.issuedAt
  };

  return { question: view, issuance };
}

/**
 * Grades against the exact server-stored issuance record, not a version or
 * correctness value supplied by the browser. The correction is returned only
 * after the answer has been evaluated.
 */
export function gradeIssuedCandidateAnswer(
  question: BankQuestion,
  issuance: IssuedQuestionRecord,
  input: {
    selectedOptionId: string;
    attemptId: string;
    sessionId: string;
    answeredAt: string;
    errorCategory?: LearningErrorCategory;
  }
): CandidateAnswerResult {
  if (!question || typeof question !== "object" || !issuance || typeof issuance !== "object") {
    throw new Error("Question and server-side issuance record are required");
  }
  if (question.status === "suspended" || question.status === "archived") {
    throw new Error("A suspended or archived question cannot be graded");
  }
  if (issuance.questionId !== question.id
    || issuance.track !== question.track
    || issuance.chapterId !== question.chapterId) {
    throw new Error("Issued question record does not match the question");
  }
  if (typeof issuance.sessionId !== "string" || !issuance.sessionId.trim()
    || input.sessionId !== issuance.sessionId) {
    throw new Error("Answer does not belong to the issued candidate session");
  }
  if (!Number.isInteger(issuance.questionVersion) || issuance.questionVersion < 1) {
    throw new Error("Issued question version is invalid");
  }
  const issuedAt = assertIsoTimestamp(issuance.issuedAt, "issuedAt");
  const answeredAt = assertIsoTimestamp(input.answeredAt, "answeredAt");
  if (answeredAt < issuedAt) throw new Error("Answer cannot predate the issued question");
  if (typeof input.attemptId !== "string" || !input.attemptId.trim()
    || input.attemptId !== input.attemptId.trim()) {
    throw new Error("Attempt ID must be non-empty and trimmed");
  }
  if (typeof input.selectedOptionId !== "string" || !input.selectedOptionId.trim()) {
    throw new Error("A selected answer option is required");
  }
  if (input.errorCategory !== undefined && !ERROR_CATEGORIES.includes(input.errorCategory)) {
    throw new Error("Unsupported learning error category");
  }

  const version: QuestionVersion | undefined = question.versions.find(
    (item) => item.version === issuance.questionVersion
  );
  if (!version) throw new Error("The issued question version is no longer available");
  if (!Array.isArray(version.options) || version.options.length !== 4) {
    throw new Error("Issued question version must contain exactly four options");
  }
  const optionIds = version.options.map((option) => option.id);
  if (new Set(optionIds).size !== 4 || !optionIds.includes(version.correctOptionId)) {
    throw new Error("Issued question answer key is invalid");
  }
  if (!optionIds.includes(input.selectedOptionId)) {
    throw new Error("Selected option does not belong to the issued question version");
  }

  const correct = input.selectedOptionId === version.correctOptionId;
  if (correct && input.errorCategory !== undefined) {
    throw new Error("An error category can only be attached to an incorrect answer");
  }

  return {
    attempt: {
      id: input.attemptId,
      questionId: question.id,
      questionVersion: version.version,
      track: question.track,
      chapterId: question.chapterId,
      sessionId: issuance.sessionId,
      selectedOptionId: input.selectedOptionId,
      correct,
      answeredAt: input.answeredAt,
      ...(input.errorCategory ? { errorCategory: input.errorCategory } : {})
    },
    correction: {
      selectedOptionId: input.selectedOptionId,
      correctOptionId: version.correctOptionId,
      correct,
      explanation: version.explanation
    }
  };
}
