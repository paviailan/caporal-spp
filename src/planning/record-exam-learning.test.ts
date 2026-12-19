import { describe, expect, it } from "vitest";
import { getOfficialMockExamPolicyRecord } from "./official-exam-policy";
import { createMockExamSession, recordMockExamAnswer, submitMockExam } from "./mock-exam-session";
import { gradeMockExamSession, type MockExamGradingResult, type PrivateMockExamQuestionVersion } from "./mock-exam-grading";
import { recordFinalizedMockExamLearning, type CandidateLearningRepository, type CandidateLearningTransaction } from "./record-exam-learning";
import type { CandidatePracticeQuestion } from "./question-selection";
import type { PracticeAttempt } from "./practice-session";
import type { LearningProgress } from "./learning-progress";
import type { ExamTrack } from "./types";

function makeQuestion(id: string, chapterId: string): CandidatePracticeQuestion {
  return {
    id, version: 1, track: "external-classic", domainId: "maths", chapterId,
    learningObjectiveId: `${chapterId}-OBJ-01`, prompt: `Énoncé ${id}`,
    options: [{ id: "A", text: "A" }, { id: "B", text: "B" }, { id: "C", text: "C" }, { id: "D", text: "D" }],
    difficulty: 2, estimatedSeconds: 45
  };
}

function resultFixture(): MockExamGradingResult {
  const policy = getOfficialMockExamPolicyRecord("external-classic");
  const [textPart, mathPart] = policy.parts;
  const q1 = makeQuestion("READ-Q", "TEXT-01");
  const q2 = makeQuestion("MATH-Q", "MATH-01");
  const privateVersions: PrivateMockExamQuestionVersion[] = [q1, q2].map(question => ({
    ...question, status: "published", correctOptionId: "B", explanation: "Correction."
  }));
  let session = createMockExamSession({
    id: "exam-service-1", startedAt: "2026-12-05T08:00:00.000Z", policy,
    questionsByPart: { [textPart.id]: [q1], [mathPart.id]: [q2] }
  });
  session = recordMockExamAnswer(session, {
    questionId: q1.id, selectedOptionId: "B", answeredAt: "2026-12-05T08:10:00.000Z"
  });
  session = recordMockExamAnswer(session, {
    questionId: q2.id, selectedOptionId: "A", answeredAt: "2026-12-05T09:10:00.000Z"
  });
  session = submitMockExam(session, "2026-12-05T09:30:00.000Z");
  return gradeMockExamSession({ session, privateQuestionVersions: privateVersions });
}

function repositoryFixture(result: MockExamGradingResult, owner = "candidate-1", returnMismatchedSession = false) {
  const attempts: PracticeAttempt[] = [];
  const audits: Array<{ examSessionId: string; insertedAttemptIds: string[] }> = [];
  const saved = new Map<ExamTrack, LearningProgress>();
  const calls = { transactions: 0, inserts: 0, saves: 0 };
  const transaction: CandidateLearningTransaction = {
    async getFinalizedExamResult(id) {
      return id === result.sessionId || returnMismatchedSession ? result : null;
    },
    async listLearningAttempts(track) {
      return attempts.filter(item => item.track === track).map(item => ({ ...item }));
    },
    async insertLearningAttempts(items) {
      calls.inserts += 1;
      for (const item of items) {
        if (attempts.some(existing => existing.id === item.id)) throw new Error("Unique attempt constraint conflict");
        attempts.push({ ...item });
      }
    },
    async saveLearningProgress(track, progress) {
      calls.saves += 1;
      saved.set(track, progress);
    },
    async appendAuditEvent(event) {
      audits.push({ examSessionId: event.examSessionId, insertedAttemptIds: [...event.insertedAttemptIds] });
    }
  };
  const repository: CandidateLearningRepository = {
    async withCandidateTransaction(candidateId, operation) {
      calls.transactions += 1;
      if (candidateId !== owner) throw new Error("Candidate ownership denied");
      return operation(transaction);
    }
  };
  return { repository, attempts, audits, saved, calls };
}

const input = {
  candidateId: "candidate-1",
  examSessionId: "exam-service-1",
  today: "2026-12-05",
  occurredAt: "2026-12-05T10:00:00.000Z",
  engineVersion: "mastery-1.0"
};

describe("transactional mock exam learning service", () => {
  it("loads the candidate-owned result, stores new evidence and saves progress", async () => {
    const result = resultFixture();
    const store = repositoryFixture(result);
    const response = await recordFinalizedMockExamLearning({ ...input, repository: store.repository });
    expect(response).toMatchObject({
      examSessionId: result.sessionId, track: "external-classic", totalAttempts: 2,
      insertedAttemptIds: ["exam:exam-service-1:MATH-Q", "exam:exam-service-1:READ-Q"],
      alreadyRecordedAttemptIds: [], engineVersion: "mastery-1.0"
    });
    expect(store.attempts).toHaveLength(2);
    expect(store.saved.get("external-classic")?.totalAttempts).toBe(2);
    expect(store.audits).toHaveLength(1);
    expect(store.calls).toEqual({ transactions: 1, inserts: 1, saves: 1 });
  });

  it("is idempotent on a repeated request and does not append duplicate evidence or audit", async () => {
    const store = repositoryFixture(resultFixture());
    const first = await recordFinalizedMockExamLearning({ ...input, repository: store.repository });
    const second = await recordFinalizedMockExamLearning({ ...input, repository: store.repository });
    expect(first.totalAttempts).toBe(second.totalAttempts);
    expect(second.insertedAttemptIds).toEqual([]);
    expect(second.alreadyRecordedAttemptIds).toHaveLength(2);
    expect(store.attempts).toHaveLength(2);
    expect(store.audits).toHaveLength(1);
    expect(store.calls.inserts).toBe(1);
    expect(store.calls.saves).toBe(2);
  });

  it("refuses a candidate ID that is not the authenticated transaction owner", async () => {
    const store = repositoryFixture(resultFixture());
    await expect(recordFinalizedMockExamLearning({
      ...input, candidateId: "another-candidate", repository: store.repository
    })).rejects.toThrow(/ownership denied/);
    expect(store.attempts).toHaveLength(0);
    expect(store.calls.saves).toBe(0);
  });

  it("does not accept an unknown exam session", async () => {
    const store = repositoryFixture(resultFixture());
    await expect(recordFinalizedMockExamLearning({
      ...input, examSessionId: "missing", repository: store.repository
    })).rejects.toThrow(/not found/);
    expect(store.attempts).toHaveLength(0);
  });

  it("validates candidate, session, engine version and audit timestamp", async () => {
    const store = repositoryFixture(resultFixture());
    await expect(recordFinalizedMockExamLearning({ ...input, candidateId: " ", repository: store.repository })).rejects.toThrow(/candidate ID/);
    await expect(recordFinalizedMockExamLearning({ ...input, examSessionId: " ", repository: store.repository })).rejects.toThrow(/session ID/);
    await expect(recordFinalizedMockExamLearning({ ...input, engineVersion: "", repository: store.repository })).rejects.toThrow(/engine version/);
    await expect(recordFinalizedMockExamLearning({ ...input, occurredAt: "not-a-date", repository: store.repository })).rejects.toThrow(/timestamp/);
  });

  it("does not write evidence if the result track is inconsistent with its attempt ledger", async () => {
    const original = resultFixture();
    const forged = { ...original, track: "external-spv" as const };
    const store = repositoryFixture(forged);
    await expect(recordFinalizedMockExamLearning({ ...input, repository: store.repository }))
      .rejects.toThrow(/different exam track/);
    expect(store.attempts).toHaveLength(0);
  });

  it("requires the result identity to match the requested exam session", async () => {
    const original = resultFixture();
    const forged = { ...original, sessionId: "other-session" };
    const store = repositoryFixture(forged, "candidate-1", true);
    await expect(recordFinalizedMockExamLearning({ ...input, repository: store.repository }))
      .rejects.toThrow(/does not match/);
    expect(store.attempts).toHaveLength(0);
  });

  it("rejects incomplete or malformed server-side audit metadata before opening a transaction", async () => {
    const store = repositoryFixture(resultFixture());
    await expect(recordFinalizedMockExamLearning({ ...input, occurredAt: "2026-12-05T10:00:00Z", repository: store.repository }))
      .rejects.toThrow(/canonical ISO/);
    expect(store.calls.transactions).toBe(0);
  });
});
