import { describe, expect, it } from "vitest";
import {
  createNeonCandidateQcmService
} from "./neon-candidate-qcm-service";
import type {
  CandidatePracticeRepository,
  CandidatePracticeSession,
  CandidateIssuedQuestion,
  CandidatePracticeAnswer,
  CandidateQuestionReport,
  CandidatePracticeSessionSummary
} from "../auth/neon-candidate-practice-repository";

const candidateId = "20000000-0000-4000-8000-000000000002";
const sessionId = "20000000-0000-4000-8000-000000000010";
const deliveryId = "20000000-0000-4000-8000-000000000011";
const optionId = "20000000-0000-4000-8000-000000000012";
const idempotencyKey = "20000000-0000-4000-8000-000000000013";

function repositoryMock() {
  const calls: { method: string; args: unknown[] }[] = [];
  const repository: CandidatePracticeRepository = {
    async startSession(...args) {
      calls.push({ method: "startSession", args });
      return {
        id: sessionId, track: "external-classic", status: "active",
        startedAt: "2026-12-09T12:00:00.000Z"
      } satisfies CandidatePracticeSession;
    },
    async issueNextQuestion(...args) {
      calls.push({ method: "issueNextQuestion", args });
      return {
        deliveryToken: deliveryId,
        question: {
          id: "20000000-0000-4000-8000-000000000020",
          version: 3, track: "external-classic", domainId: "math-arithmetic",
          chapterId: "math-arithmetic-addition", learningObjectiveId: "addition",
          prompt: "Combien font 2 + 2 ?",
          options: [
            { id: optionId, text: "4" },
            { id: "20000000-0000-4000-8000-000000000014", text: "3" },
            { id: "20000000-0000-4000-8000-000000000015", text: "5" },
            { id: "20000000-0000-4000-8000-000000000016", text: "6" }
          ],
          difficulty: 1, estimatedSeconds: 30
        },
        issuedAt: "2026-12-09T12:00:00.000Z"
      } satisfies CandidateIssuedQuestion;
    },
    async submitAnswer(...args) {
      calls.push({ method: "submitAnswer", args });
      return {
        attemptId: "20000000-0000-4000-8000-000000000021",
        questionId: "20000000-0000-4000-8000-000000000020",
        questionVersion: 3, track: "external-classic", chapterId: "math-arithmetic-addition",
        sessionId, selectedOptionId: optionId, correct: true,
        answeredAt: "2026-12-09T12:01:00.000Z",
        correction: { correctOptionId: optionId, explanation: "2 + 2 = 4." }
      } satisfies CandidatePracticeAnswer;
    },
    async submitReport(...args) {
      calls.push({ method: "submitReport", args });
      return {
        id: "20000000-0000-4000-8000-000000000022",
        questionId: "20000000-0000-4000-8000-000000000020",
        questionVersion: 3, category: "incorrect-answer",
        description: "La réponse est incorrecte.", promptSnapshot: "Combien font 2 + 2 ?", status: "open",
        submittedAt: "2026-12-09T12:02:00.000Z"
      } satisfies CandidateQuestionReport;
    },
    async listOwnReports(...args) {
      calls.push({ method: "listOwnReports", args });
      return [{ id: "20000000-0000-4000-8000-000000000022", questionId: "20000000-0000-4000-8000-000000000020", questionVersion: 3, category: "incorrect-answer", description: "La réponse est incorrecte.", promptSnapshot: "Combien font 2 + 2 ?", status: "open", submittedAt: "2026-12-09T12:02:00.000Z" }];
    },
    async listSessions(...args) {
      calls.push({ method: "listSessions", args });
      return [{
        id: sessionId, track: "external-classic", status: "completed",
        startedAt: "2026-12-09T12:00:00.000Z", totalAttempts: 1,
        correctAttempts: 1, accuracyPercent: 100
      } satisfies CandidatePracticeSessionSummary];
    },
    async closeSession(...args) {
      calls.push({ method: "closeSession", args });
      return {
        id: sessionId, track: "external-classic", status: args[2],
        startedAt: "2026-12-09T12:00:00.000Z"
      } satisfies CandidatePracticeSession;
    },
    async getProgress(...args) {
      calls.push({ method: "getProgress", args });
      return { totalAttempts: 0 } as unknown as import("./learning-progress").LearningProgress;
    }
  };
  return { repository, calls };
}

describe("Neon candidate QCM service", () => {
  it("returns 401 before accessing the repository without a server session", async () => {
    const db = repositoryMock();
    const service = createNeonCandidateQcmService({
      repository: db.repository,
      authenticator: { async getAuthenticatedUserId() { return null; } }
    });
    const result = await service.startSession({ body: { track: "external-classic" } });
    expect(result).toMatchObject({ status: 401, body: { error: { code: "unauthenticated" } } });
    expect(db.calls).toHaveLength(0);
  });

  it("uses the authenticated user ID and rejects client-supplied identity fields", async () => {
    const db = repositoryMock();
    const service = createNeonCandidateQcmService({
      repository: db.repository,
      authenticator: { async getAuthenticatedUserId() { return candidateId; } }
    });
    const valid = await service.startSession({ body: { track: "external-classic" } });
    const forged = await service.startSession({
      body: { track: "external-classic", candidateId, role: "admin" }
    });
    expect(valid).toMatchObject({ status: 201, body: { data: { id: sessionId } } });
    expect(forged).toMatchObject({ status: 400 });
    expect(db.calls).toEqual([{ method: "startSession", args: [candidateId, "external-classic"] }]);
  });

  it("returns a safe question projection and rejects unsupported filters", async () => {
    const db = repositoryMock();
    const service = createNeonCandidateQcmService({
      repository: db.repository,
      authenticator: { async getAuthenticatedUserId() { return candidateId; } }
    });
    const result = await service.nextQuestion({
      sessionId, filters: { domainId: "math-arithmetic", difficulty: 1 }
    });
    const invalid = await service.nextQuestion({ sessionId, filters: { answerKey: true } });
    expect(result).toMatchObject({
      status: 200,
      body: { data: { deliveryId, question: { prompt: "Combien font 2 + 2 ?" } } }
    });
    expect(JSON.stringify(result)).not.toContain("correctOptionId");
    expect(JSON.stringify(result)).not.toContain("explanation");
    expect(invalid).toMatchObject({ status: 400 });
    expect(db.calls).toHaveLength(1);
  });

  it("submits an answer using only validated delivery, option and idempotency IDs", async () => {
    const db = repositoryMock();
    const service = createNeonCandidateQcmService({
      repository: db.repository,
      authenticator: { async getAuthenticatedUserId() { return candidateId; } }
    });
    const result = await service.submitAnswer({
      sessionId,
      body: { deliveryId, selectedOptionId: optionId, idempotencyKey }
    });
    expect(result).toMatchObject({
      status: 200, body: { data: { correct: true, correction: { correctOptionId: optionId } } }
    });
    expect(db.calls[0]).toEqual({
      method: "submitAnswer",
      args: [{
        candidateId, sessionId, deliveryToken: deliveryId,
        selectedOptionId: optionId, idempotencyKey
      }]
    });
  });

  it("does not list candidate reports without a server session", async () => {
    const db = repositoryMock();
    const service = createNeonCandidateQcmService({ repository: db.repository, authenticator: { async getAuthenticatedUserId() { return null; } } });
    const result = await service.listOwnReports();
    expect(result).toMatchObject({ status: 401, body: { error: { code: "unauthenticated" } } });
    expect(db.calls).toHaveLength(0);
  });

  it("lists only the authenticated candidate's own reports", async () => {
    const db = repositoryMock();
    const service = createNeonCandidateQcmService({ repository: db.repository, authenticator: { async getAuthenticatedUserId() { return candidateId; } } });
    const result = await service.listOwnReports();
    expect(result).toMatchObject({ status: 200, body: { data: [{ status: "open", questionVersion: 3 }] } });
    expect(db.calls).toEqual([{ method: "listOwnReports", args: [candidateId] }]);
  });

  it("lists only the authenticated candidate's sessions", async () => {
    const db = repositoryMock();
    const service = createNeonCandidateQcmService({
      repository: db.repository,
      authenticator: { async getAuthenticatedUserId() { return candidateId; } }
    });
    const result = await service.listSessions({ track: "external-spv" });
    expect(result).toMatchObject({ status: 200, body: { data: [{ id: sessionId }] } });
    expect(db.calls[0]).toEqual({ method: "listSessions", args: [candidateId, "external-spv"] });
  });

  it("validates track before reading candidate mastery progress", async () => {
    const db = repositoryMock();
    const service = createNeonCandidateQcmService({
      repository: db.repository,
      authenticator: { async getAuthenticatedUserId() { return candidateId; } }
    });
    const result = await service.getProgress({ track: "internal" });
    expect(result).toMatchObject({ status: 400 });
    expect(db.calls).toHaveLength(0);
  });

  it("loads objective and chapter progress only for the authenticated candidate track", async () => {
    const db = repositoryMock();
    const service = createNeonCandidateQcmService({
      repository: db.repository,
      authenticator: { async getAuthenticatedUserId() { return candidateId; } }
    });
    const result = await service.getProgress({ track: "external-classic" });
    expect(result).toMatchObject({ status: 200, body: { data: { totalAttempts: 0 } } });
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0].method).toBe("getProgress");
    expect(db.calls[0].args[0]).toBe(candidateId);
    expect(db.calls[0].args[1]).toBe("external-classic");
  });

  it("closes a candidate-owned session through the server identity", async () => {
    const db = repositoryMock();
    const service = createNeonCandidateQcmService({
      repository: db.repository,
      authenticator: { async getAuthenticatedUserId() { return candidateId; } }
    });
    const result = await service.completeSession({ sessionId });
    expect(result).toMatchObject({ status: 200, body: { data: { status: "completed" } } });
    expect(db.calls[0]).toEqual({ method: "closeSession", args: [candidateId, sessionId, "completed"] });
  });

  it("creates a candidate report with normalized validated content", async () => {
    const db = repositoryMock();
    const service = createNeonCandidateQcmService({
      repository: db.repository,
      authenticator: { async getAuthenticatedUserId() { return candidateId; } }
    });
    const result = await service.submitReport({
      sessionId, deliveryId,
      body: { category: "incorrect-answer", description: "  La réponse est incorrecte.  " }
    });
    expect(result).toMatchObject({ status: 201, body: { data: { status: "open" } } });
    expect(db.calls[0].args[0]).toMatchObject({
      candidateId, sessionId, deliveryToken: deliveryId,
      category: "incorrect-answer", description: "La réponse est incorrecte."
    });
  });
});
