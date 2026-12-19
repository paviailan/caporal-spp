import type { MockExamGradingResult } from "./mock-exam-grading";
import { buildLearningProgress, type ChapterImportance, type LearningProgress } from "./learning-progress";
import type { PracticeAttempt } from "./practice-session";
import type { ExamTrack } from "./types";

export interface LearningEvidenceMerge {
  attempts: PracticeAttempt[];
  insertedAttemptIds: string[];
  alreadyRecordedAttemptIds: string[];
}

/** Stable field comparison used to make retrying the same write idempotent. */
function sameAttempt(a: PracticeAttempt, b: PracticeAttempt): boolean {
  return a.id === b.id
    && a.questionId === b.questionId
    && a.questionVersion === b.questionVersion
    && a.track === b.track
    && a.chapterId === b.chapterId
    && a.difficulty === b.difficulty
    && a.sessionId === b.sessionId
    && a.selectedOptionId === b.selectedOptionId
    && a.correct === b.correct
    && a.answeredAt === b.answeredAt
    && a.errorCategory === b.errorCategory
    && a.invalidated === b.invalidated
    && a.technicalInterruption === b.technicalInterruption;
}

function assertAttempt(attempt: PracticeAttempt, track: ExamTrack): void {
  if (attempt && typeof attempt === "object" && attempt.track !== track) {
    throw new Error("Attempt belongs to a different exam track");
  }
  if (!attempt || typeof attempt !== "object"
    || typeof attempt.id !== "string" || !attempt.id.trim() || attempt.id !== attempt.id.trim()
    || typeof attempt.questionId !== "string" || !attempt.questionId.trim()
    || !Number.isInteger(attempt.questionVersion) || attempt.questionVersion < 1
    || attempt.track !== track
    || typeof attempt.chapterId !== "string" || !attempt.chapterId.trim()
    || !Number.isInteger(attempt.difficulty) || ![1, 2, 3, 4].includes(attempt.difficulty)
    || typeof attempt.sessionId !== "string" || !attempt.sessionId.trim()
    || typeof attempt.selectedOptionId !== "string" || !attempt.selectedOptionId.trim()
    || typeof attempt.correct !== "boolean"
    || typeof attempt.answeredAt !== "string"
    || !Number.isFinite(Date.parse(attempt.answeredAt))
    || new Date(Date.parse(attempt.answeredAt)).toISOString() !== attempt.answeredAt) {
    throw new Error("Learning evidence contains an invalid attempt");
  }
}

/**
 * Merges attempts from one finalized mock exam into a candidate's evidence ledger.
 * Identical IDs and payloads are safe retries; an ID reused with different data is
 * a hard conflict. The function is pure and never mutates its inputs.
 */
export function mergeMockExamLearningEvidence(
  existingAttempts: PracticeAttempt[],
  result: MockExamGradingResult
): LearningEvidenceMerge {
  if (!Array.isArray(existingAttempts)) throw new Error("Existing learning evidence must be an array");
  if (!result || (result.status !== "submitted" && result.status !== "expired")) {
    throw new Error("Only a finalized mock exam result can add learning evidence");
  }
  if (result.track !== "external-classic" && result.track !== "external-spv") {
    throw new Error("Mock exam result has an unsupported track");
  }
  if (!result.sessionId.trim() || !result.policyId.trim() || !result.policyVersion.trim()) {
    throw new Error("Mock exam result identity is incomplete");
  }
  const finalizedTime = Date.parse(result.finalizedAt);
  if (!Number.isFinite(finalizedTime) || new Date(finalizedTime).toISOString() !== result.finalizedAt) {
    throw new Error("Mock exam finalization timestamp is invalid");
  }
  if (!Array.isArray(result.learningAttempts)) throw new Error("Mock exam learning attempts must be an array");

  const byId = new Map<string, PracticeAttempt>();
  for (const attempt of existingAttempts) {
    assertAttempt(attempt, result.track);
    if (byId.has(attempt.id)) throw new Error(`Existing learning evidence has duplicate attempt ID: ${attempt.id}`);
    byId.set(attempt.id, attempt);
  }

  const insertedAttemptIds: string[] = [];
  const alreadyRecordedAttemptIds: string[] = [];
  for (const attempt of result.learningAttempts) {
    assertAttempt(attempt, result.track);
    if (attempt.sessionId !== result.sessionId || attempt.id !== `exam:${result.sessionId}:${attempt.questionId}`) {
      throw new Error("Exam learning evidence does not belong to the finalized exam session");
    }
    if (attempt.answeredAt !== result.finalizedAt || attempt.invalidated || attempt.technicalInterruption) {
      throw new Error("Exam learning evidence has an inconsistent timestamp or invalid status");
    }
    const previous = byId.get(attempt.id);
    if (previous) {
      if (!sameAttempt(previous, attempt)) {
        throw new Error(`Learning attempt ID conflict: ${attempt.id}`);
      }
      alreadyRecordedAttemptIds.push(attempt.id);
    } else {
      byId.set(attempt.id, { ...attempt });
      insertedAttemptIds.push(attempt.id);
    }
  }

  return {
    attempts: [...byId.values()].sort((a, b) =>
      a.answeredAt.localeCompare(b.answeredAt) || a.id.localeCompare(b.id)),
    insertedAttemptIds: insertedAttemptIds.sort(),
    alreadyRecordedAttemptIds: alreadyRecordedAttemptIds.sort()
  };
}

export interface CandidateLearningSnapshot {
  track: ExamTrack;
  attempts: PracticeAttempt[];
  progress: LearningProgress;
  insertedAttemptIds: string[];
  alreadyRecordedAttemptIds: string[];
}

/** Creates the updated progress view from an existing ledger plus one finalized exam. */
export function buildCandidateLearningSnapshot(input: {
  track: ExamTrack;
  existingAttempts: PracticeAttempt[];
  examResult: MockExamGradingResult;
  chapters: ChapterImportance[];
  today: string;
}): CandidateLearningSnapshot {
  if (input.examResult.track !== input.track) {
    throw new Error("Mock exam result belongs to a different candidate track");
  }
  const merged = mergeMockExamLearningEvidence(input.existingAttempts, input.examResult);
  const progress = buildLearningProgress(input.track, merged.attempts, input.chapters, input.today);
  return {
    track: input.track,
    attempts: merged.attempts,
    progress,
    insertedAttemptIds: merged.insertedAttemptIds,
    alreadyRecordedAttemptIds: merged.alreadyRecordedAttemptIds
  };
}
