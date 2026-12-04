import type { ExamTrack } from "./types";

export interface PublishedPracticeQuestion {
  id: string;
  version: number;
  track: ExamTrack;
  status: "published" | "draft" | "suspended" | "archived";
  options: { id: string; text: string }[];
  correctOptionId: string;
  explanation: string;
}

export interface PracticeAttempt {
  id: string;
  questionId: string;
  questionVersion: number;
  track: ExamTrack;
  selectedOptionId: string;
  correct: boolean;
  answeredAt: string;
}

/** Records an answer against the exact published question version shown to the candidate. */
export function recordPracticeAnswer(
  question: PublishedPracticeQuestion,
  selectedOptionId: string,
  answeredAt: string,
  attemptId: string
): PracticeAttempt {
  if (!question || typeof question !== "object") throw new Error("A question is required");
  if (question.status !== "published") throw new Error("Only published questions can be used in practice");
  if (!question.id.trim() || !Number.isInteger(question.version) || question.version < 1) {
    throw new Error("Question identity and version are invalid");
  }
  if (!["external-classic", "external-spv"].includes(question.track)) throw new Error("Unsupported exam track");
  if (!Array.isArray(question.options) || question.options.length !== 4) throw new Error("A practice question must have four options");
  const optionIds = question.options.map((option) => option.id);
  if (optionIds.some((id) => !id.trim()) || new Set(optionIds).size !== 4) throw new Error("Question option IDs must be unique and non-empty");
  if (!optionIds.includes(question.correctOptionId)) throw new Error("Correct option must exist in the question");
  if (!optionIds.includes(selectedOptionId)) throw new Error("Selected option does not belong to this question");
  if (!attemptId.trim()) throw new Error("Attempt ID must be non-empty");
  const timestamp = Date.parse(answeredAt);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== answeredAt) {
    throw new Error("answeredAt must be a valid ISO timestamp");
  }
  return {
    id: attemptId,
    questionId: question.id,
    questionVersion: question.version,
    track: question.track,
    selectedOptionId,
    correct: selectedOptionId === question.correctOptionId,
    answeredAt
  };
}

export function summarizePracticeAttempts(attempts: PracticeAttempt[]): {
  total: number;
  correct: number;
  accuracyPercent: number;
} {
  if (!Array.isArray(attempts)) throw new Error("Attempts must be an array");
  const ids = new Set<string>();
  for (const attempt of attempts) {
    if (!attempt || typeof attempt.id !== "string" || !attempt.id.trim() || ids.has(attempt.id)) {
      throw new Error("Attempt IDs must be unique and non-empty");
    }
    ids.add(attempt.id);
    if (typeof attempt.correct !== "boolean") throw new Error("Attempt correctness must be boolean");
  }
  const correct = attempts.filter((attempt) => attempt.correct).length;
  return {
    total: attempts.length,
    correct,
    accuracyPercent: attempts.length === 0 ? 0 : Math.round((correct / attempts.length) * 100)
  };
}
