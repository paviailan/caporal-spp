import { getTrackPedagogicalCatalog } from "./catalog";
import { buildCandidateLearningSnapshot } from "./learning-evidence";
import type { MockExamGradingResult } from "./mock-exam-grading";
import type { LearningProgress } from "./learning-progress";
import type { PracticeAttempt } from "./practice-session";
import type { ExamTrack } from "./types";

export interface CandidateLearningTransaction {
  /** Must return only a finalized result owned by the transaction's candidate. */
  getFinalizedExamResult(examSessionId: string): Promise<MockExamGradingResult | null>;
  /** Must return the candidate's canonical attempt ledger for the requested track. */
  listLearningAttempts(track: ExamTrack): Promise<PracticeAttempt[]>;
  /**
   * Must insert with a unique (candidate_id, attempt_id) constraint.
   * Identical retries are no-ops; conflicting payloads must abort the transaction.
   */
  insertLearningAttempts(attempts: PracticeAttempt[]): Promise<void>;
  /** Upsert a derived snapshot in the same transaction as the evidence inserts. */
  saveLearningProgress(track: ExamTrack, progress: LearningProgress, engineVersion: string): Promise<void>;
  /** Append an immutable audit event in the same transaction. */
  appendAuditEvent(event: {
    type: "mock-exam-learning-evidence-recorded";
    examSessionId: string;
    insertedAttemptIds: string[];
    engineVersion: string;
    occurredAt: string;
  }): Promise<void>;
}

export interface CandidateLearningRepository {
  /**
   * Opens a transaction scoped to one authenticated candidate. The implementation
   * must not accept a candidate ID supplied by the browser without server auth.
   */
  withCandidateTransaction<T>(
    candidateId: string,
    operation: (transaction: CandidateLearningTransaction) => Promise<T>
  ): Promise<T>;
}

export interface RecordExamLearningResult {
  examSessionId: string;
  track: ExamTrack;
  totalAttempts: number;
  insertedAttemptIds: string[];
  alreadyRecordedAttemptIds: string[];
  progress: LearningProgress;
  engineVersion: string;
}

/**
 * Application-layer use case. candidateId must come from the server's authenticated
 * principal. The repository must scope reads/writes to that candidate and guarantee
 * transactional uniqueness; this module does not implement authentication or SQL.
 */
export async function recordFinalizedMockExamLearning(input: {
  repository: CandidateLearningRepository;
  candidateId: string;
  examSessionId: string;
  today: string;
  occurredAt: string;
  engineVersion: string;
}): Promise<RecordExamLearningResult> {
  if (typeof input.candidateId !== "string" || !input.candidateId.trim()) {
    throw new Error("An authenticated candidate ID is required");
  }
  if (typeof input.examSessionId !== "string" || !input.examSessionId.trim()) {
    throw new Error("An exam session ID is required");
  }
  if (typeof input.engineVersion !== "string" || !input.engineVersion.trim()) {
    throw new Error("A learning engine version is required");
  }
  const occurredAt = Date.parse(input.occurredAt);
  if (!Number.isFinite(occurredAt) || new Date(occurredAt).toISOString() !== input.occurredAt) {
    throw new Error("Audit timestamp must be a canonical ISO timestamp");
  }

  return input.repository.withCandidateTransaction(input.candidateId, async transaction => {
    const result = await transaction.getFinalizedExamResult(input.examSessionId);
    if (!result) throw new Error("Finalized mock exam result was not found for this candidate");
    if (result.sessionId !== input.examSessionId) {
      throw new Error("Stored mock exam result does not match the requested session");
    }
    if (result.status !== "submitted" && result.status !== "expired") {
      throw new Error("Only finalized mock exam results can update learning progress");
    }

    const catalog = getTrackPedagogicalCatalog(result.track);
    const chapters = catalog.domains.flatMap(domain => domain.chapters.map(chapter => ({
      chapterId: chapter.id,
      importance: chapter.importance
    })));
    const existingAttempts = await transaction.listLearningAttempts(result.track);
    const snapshot = buildCandidateLearningSnapshot({
      track: result.track,
      existingAttempts,
      examResult: result,
      chapters,
      today: input.today
    });
    const newAttempts = snapshot.attempts.filter(attempt =>
      snapshot.insertedAttemptIds.includes(attempt.id));
    if (newAttempts.length > 0) {
      await transaction.insertLearningAttempts(newAttempts);
      await transaction.appendAuditEvent({
        type: "mock-exam-learning-evidence-recorded",
        examSessionId: input.examSessionId,
        insertedAttemptIds: [...snapshot.insertedAttemptIds],
        engineVersion: input.engineVersion,
        occurredAt: input.occurredAt
      });
    }
    await transaction.saveLearningProgress(result.track, snapshot.progress, input.engineVersion);

    return {
      examSessionId: input.examSessionId,
      track: result.track,
      totalAttempts: snapshot.progress.totalAttempts,
      insertedAttemptIds: snapshot.insertedAttemptIds,
      alreadyRecordedAttemptIds: snapshot.alreadyRecordedAttemptIds,
      progress: snapshot.progress,
      engineVersion: input.engineVersion
    };
  });
}
