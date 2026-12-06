import { describe, expect, it } from "vitest";
import { sampleClassicArithmeticQuestions } from "../content/sample-classic-arithmetic";
import { getTrackPedagogicalCatalog, type TrackPedagogicalCatalog } from "./catalog";
import type { BankQuestion } from "./question-bank";
import {
  handleGetNextPracticeQuestion, handleStartPracticeSession, handleSubmitPracticeAnswer,
  handleSubmitQuestionReport, type CandidatePracticeSession, type CandidateQcmHandlerDependencies,
  type CandidateQcmRepository, type CandidateQcmTransaction, type StoredIssuedQuestion,
  type StoredPracticeAnswer, type NewQuestionReportRecord
} from "./qcm-api-handlers";

const candidateId = "10000000-0000-4000-8000-000000000001";
const sessionId = "20000000-0000-4000-8000-000000000001";
const deliveryId = "30000000-0000-4000-8000-000000000001";
const attemptId = "40000000-0000-4000-8000-000000000001";
const reportId = "50000000-0000-4000-8000-000000000001";
const idempotencyKey = "60000000-0000-4000-8000-000000000001";
const optionIds = [
  "70000000-0000-4000-8000-000000000001", "70000000-0000-4000-8000-000000000002",
  "70000000-0000-4000-8000-000000000003", "70000000-0000-4000-8000-000000000004"
];
const now = "2026-12-06T09:45:00.000Z";

function publishedQuestion(): BankQuestion {
  const source = sampleClassicArithmeticQuestions[0];
  const version = source.versions[0];
  return {
    ...source, status: "published",
    versions: [{ ...version, correctOptionId: optionIds[version.options.findIndex(option => option.id === version.correctOptionId)], options: version.options.map((option, index) => ({ ...option, id: optionIds[index] })) }],
    reviews: [
      { stage: "source", decision: "approved", reviewerId: "editor-1", reviewedAt: "2026-12-05" },
      { stage: "pedagogical", decision: "approved", reviewerId: "editor-2", reviewedAt: "2026-12-05" }
    ]
  };
}

function fixture(options: { authenticatedUserId?: string | null; question?: BankQuestion; generatedId?: string } = {}) {
  const question = options.question ?? publishedQuestion();
  const catalog: TrackPedagogicalCatalog = getTrackPedagogicalCatalog("external-classic");
  let session: CandidatePracticeSession | null = null;
  let issued: StoredIssuedQuestion | null = null;
  const answers: StoredPracticeAnswer[] = [];
  const reports: NewQuestionReportRecord[] = [];
  const calls = { auth: 0, transactions: 0, createdSessions: 0, issued: 0, savedAnswers: 0, savedReports: 0 };
  const transaction: CandidateQcmTransaction = {
    async createPracticeSession(input) {
      calls.createdSessions++;
      session = { id: sessionId, candidateId: input.candidateId, track: input.track, status: "active", startedAt: input.startedAt };
      return session;
    },
    async getPracticeSession(requestedSessionId, requestedCandidateId) {
      if (!session || session.id !== requestedSessionId || session.candidateId !== requestedCandidateId) return null;
      return session;
    },
    async selectNextPublishedQuestion(currentSession) {
      if (currentSession.track !== question.track) return null;
      return question;
    },
    async insertIssuedQuestion(input) {
      calls.issued++;
      issued = { deliveryId, question: input.question, issuance: input.issuance };
      return { deliveryId };
    },
    async getIssuedQuestion(requestedDeliveryId, requestedSessionId, requestedCandidateId) {
      if (!issued || issued.deliveryId !== requestedDeliveryId || issued.issuance.sessionId !== requestedSessionId
        || session?.candidateId !== requestedCandidateId) return null;
      return issued;
    },
    async findPracticeAnswerByIdempotencyKey(_requestedCandidateId, key) {
      return answers.find(answer => answer.idempotencyKey === key) ?? null;
    },
    async findPracticeAnswerByDelivery(requestedDeliveryId) {
      return answers.find(answer => answer.deliveryId === requestedDeliveryId) ?? null;
    },
    async recordPracticeAnswer(input, answeredAt) {
      if (!issued || issued.deliveryId !== input.deliveryId || issued.consumedAt
        || answers.some(answer => answer.deliveryId === input.deliveryId)) {
        throw new Error("Question delivery has already been consumed");
      }
      answers.push(input);
      issued = { ...issued, consumedAt: answeredAt };
      calls.savedAnswers++;
      return input.result;
    },
    async insertQuestionReport(input) {
      if (reports.some(report => report.deliveryId === input.deliveryId)) {
        throw new Error("Question delivery already has a report");
      }
      const saved = { ...input.report, id: reportId };
      reports.push({ ...input, report: saved });
      calls.savedReports++;
      return saved;
    }
  };
  const repository: CandidateQcmRepository = {
    async withCandidateQcmTransaction(authenticatedCandidateId, operation) {
      calls.transactions++;
      if (authenticatedCandidateId !== candidateId) throw new Error("Candidate scope mismatch");
      return operation(transaction);
    }
  };
  const dependencies: CandidateQcmHandlerDependencies = {
    authenticator: { async getAuthenticatedUserId() {
      calls.auth++;
      return options.authenticatedUserId === undefined ? candidateId : options.authenticatedUserId;
    } },
    repository, now: () => now, createId: () => options.generatedId ?? attemptId
  };
  return { dependencies, calls, answers, reports, getSession: () => session, getIssued: () => issued, question, catalog };
}

describe("candidate QCM API handlers", () => {
  it("authenticates before parsing or opening a transaction", async () => {
    const db = fixture({ authenticatedUserId: null });
    const response = await handleStartPracticeSession({ body: null }, db.dependencies);
    expect(response.status).toBe(401);
    expect(db.calls).toMatchObject({ auth: 1, transactions: 0, createdSessions: 0 });
  });

  it("starts a session with a server-owned candidate ID and timestamp", async () => {
    const db = fixture();
    const response = await handleStartPracticeSession({ body: { track: "external-classic" } }, db.dependencies);
    expect(response.status).toBe(201);
    expect(db.getSession()).toMatchObject({ id: sessionId, candidateId, track: "external-classic", status: "active", startedAt: now });
  });

  it("rejects candidate-supplied identity, status and timestamps", async () => {
    const db = fixture();
    const response = await handleStartPracticeSession({
      body: { track: "external-classic", candidateId: "victim", status: "completed", startedAt: now }
    }, db.dependencies);
    expect(response.status).toBe(400);
    expect(db.calls.createdSessions).toBe(0);
  });

  it("delivers only the candidate-safe question projection", async () => {
    const db = fixture();
    await handleStartPracticeSession({ body: { track: "external-classic" } }, db.dependencies);
    const response = await handleGetNextPracticeQuestion({ sessionId }, db.dependencies);
    expect(response.status).toBe(200);
    expect(db.getIssued()?.issuance).toMatchObject({ sessionId, questionId: db.question.id, questionVersion: 1, issuedAt: now });
    const payload = JSON.stringify(response.body);
    expect(payload).toContain("Quel nombre est le plus grand ?");
    expect(payload).not.toContain("correctOptionId");
    expect(payload).not.toContain("explanation");
    expect(payload).not.toContain("sources");
    expect(payload).not.toContain("reviews");
    expect(response.body).toHaveProperty("data.deliveryId", deliveryId);
  });

  it("rejects invalid session IDs and forged session ownership", async () => {
    const db = fixture();
    expect((await handleGetNextPracticeQuestion({ sessionId: "not-a-uuid" }, db.dependencies)).status).toBe(400);
    const missing = await handleGetNextPracticeQuestion({ sessionId: "20000000-0000-4000-8000-000000000099" }, db.dependencies);
    expect(missing.status).toBe(404);
    expect(db.calls.issued).toBe(0);
  });

  it("grades on the exact server-held issuance and uses the server clock", async () => {
    const db = fixture();
    await handleStartPracticeSession({ body: { track: "external-classic" } }, db.dependencies);
    await handleGetNextPracticeQuestion({ sessionId }, db.dependencies);
    const response = await handleSubmitPracticeAnswer({
      sessionId, body: { deliveryId, selectedOptionId: optionIds[0], idempotencyKey }
    }, db.dependencies);
    expect(response.status).toBe(200);
    expect(db.answers).toHaveLength(1);
    expect(db.answers[0].result.attempt).toMatchObject({
      questionId: db.question.id, questionVersion: 1, selectedOptionId: optionIds[0],
      correct: true, answeredAt: now, sessionId
    });
    expect(response.body).toHaveProperty("data.correction.correctOptionId", optionIds[0]);
    expect(db.getIssued()?.consumedAt).toBe(now);
  });

  it("returns an idempotent replay without creating a second attempt", async () => {
    const db = fixture();
    await handleStartPracticeSession({ body: { track: "external-classic" } }, db.dependencies);
    await handleGetNextPracticeQuestion({ sessionId }, db.dependencies);
    const body = { deliveryId, selectedOptionId: optionIds[1], idempotencyKey };
    const first = await handleSubmitPracticeAnswer({ sessionId, body }, db.dependencies);
    const replay = await handleSubmitPracticeAnswer({ sessionId, body }, db.dependencies);
    expect(first).toEqual(replay);
    expect(db.calls.savedAnswers).toBe(1);
  });

  it("rejects a reused idempotency key with a different payload", async () => {
    const db = fixture();
    await handleStartPracticeSession({ body: { track: "external-classic" } }, db.dependencies);
    await handleGetNextPracticeQuestion({ sessionId }, db.dependencies);
    await handleSubmitPracticeAnswer({ sessionId, body: { deliveryId, selectedOptionId: optionIds[1], idempotencyKey } }, db.dependencies);
    const conflict = await handleSubmitPracticeAnswer({
      sessionId, body: { deliveryId, selectedOptionId: optionIds[2], idempotencyKey }
    }, db.dependencies);
    expect(conflict.status).toBe(409);
    expect(db.calls.savedAnswers).toBe(1);
  });

  it("rejects a second answer using another idempotency key", async () => {
    const db = fixture();
    await handleStartPracticeSession({ body: { track: "external-classic" } }, db.dependencies);
    await handleGetNextPracticeQuestion({ sessionId }, db.dependencies);
    await handleSubmitPracticeAnswer({ sessionId, body: { deliveryId, selectedOptionId: optionIds[1], idempotencyKey } }, db.dependencies);
    const second = await handleSubmitPracticeAnswer({
      sessionId, body: { deliveryId, selectedOptionId: optionIds[2], idempotencyKey: "60000000-0000-4000-8000-000000000002" }
    }, db.dependencies);
    expect(second.status).toBe(409);
    expect(db.calls.savedAnswers).toBe(1);
  });

  it("rejects client correctness, timestamps, role and forged ownership fields", async () => {
    const db = fixture();
    const response = await handleSubmitPracticeAnswer({
      sessionId,
      body: { deliveryId, selectedOptionId: optionIds[0], idempotencyKey, correct: true, answeredAt: now, candidateId, role: "admin" }
    }, db.dependencies);
    expect(response.status).toBe(400);
    expect(db.calls.savedAnswers).toBe(0);
  });

  it("fails closed when the server-side ID generator returns a malformed UUID", async () => {
    const db = fixture({ generatedId: "not-a-uuid" });
    await handleStartPracticeSession({ body: { track: "external-classic" } }, db.dependencies);
    await handleGetNextPracticeQuestion({ sessionId }, db.dependencies);
    const response = await handleSubmitPracticeAnswer({
      sessionId, body: { deliveryId, selectedOptionId: optionIds[0], idempotencyKey }
    }, db.dependencies);
    expect(response.status).toBe(500);
    expect(db.calls.savedAnswers).toBe(0);
    expect(JSON.stringify(response)).not.toContain("not-a-uuid");
  });

  it("rejects an error category on a correct answer", async () => {
    const db = fixture();
    await handleStartPracticeSession({ body: { track: "external-classic" } }, db.dependencies);
    await handleGetNextPracticeQuestion({ sessionId }, db.dependencies);
    const response = await handleSubmitPracticeAnswer({
      sessionId, body: { deliveryId, selectedOptionId: optionIds[0], idempotencyKey, errorCategory: "rushed" }
    }, db.dependencies);
    expect(response.status).toBe(400);
    expect(db.calls.savedAnswers).toBe(0);
  });

  it("creates a report with server-owned author and issued question snapshot", async () => {
    const db = fixture();
    await handleStartPracticeSession({ body: { track: "external-classic" } }, db.dependencies);
    await handleGetNextPracticeQuestion({ sessionId }, db.dependencies);
    const before = structuredClone(db.question);
    const oldPrompt = db.question.versions[0].prompt;
    db.question.versions.push({ ...db.question.versions[0], version: 2, prompt: "Nouvel énoncé après révision." });
    db.question.currentVersion = 2;
    db.question.status = "update-needed";
    const response = await handleSubmitQuestionReport({
      sessionId, deliveryId,
      body: { category: "incorrect-answer", description: "Je pense que la réponse proposée est incorrecte.", suggestedAnswer: "0,65" }
    }, db.dependencies);
    expect(response.status).toBe(201);
    expect(db.reports).toHaveLength(1);
    expect(db.reports[0].report).toMatchObject({
      reporterId: candidateId, questionId: db.question.id, questionVersion: 1,
      questionPromptSnapshot: oldPrompt, status: "open", suggestedAnswer: "0,65"
    });
    expect(db.question).not.toEqual(before);
    expect(db.question.currentVersion).toBe(2);
    expect(JSON.stringify(response.body)).not.toContain("correctOptionId");
  });

  it("rejects forged report metadata and oversized descriptions", async () => {
    const db = fixture();
    await handleStartPracticeSession({ body: { track: "external-classic" } }, db.dependencies);
    await handleGetNextPracticeQuestion({ sessionId }, db.dependencies);
    const response = await handleSubmitQuestionReport({
      sessionId, deliveryId,
      body: { category: "incorrect-answer", description: "Erreur", reporterId: "victim", questionVersion: 99, status: "resolved", decision: "corrected" }
    }, db.dependencies);
    expect(response.status).toBe(400);
    const oversized = await handleSubmitQuestionReport({
      sessionId, deliveryId, body: { category: "other", description: "x".repeat(2001) }
    }, db.dependencies);
    expect(oversized.status).toBe(400);
    expect(db.calls.savedReports).toBe(0);
  });

  it("maps duplicate report creation to a safe error response", async () => {
    const db = fixture();
    await handleStartPracticeSession({ body: { track: "external-classic" } }, db.dependencies);
    await handleGetNextPracticeQuestion({ sessionId }, db.dependencies);
    const first = await handleSubmitQuestionReport({ sessionId, deliveryId, body: { category: "other", description: "Problème" } }, db.dependencies);
    const second = await handleSubmitQuestionReport({ sessionId, deliveryId, body: { category: "other", description: "Autre signalement" } }, db.dependencies);
    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(JSON.stringify(second)).not.toContain("Question delivery already has a report");
  });

  it("does not deliver a question from a different competition track", async () => {
    const spvQuestion = { ...publishedQuestion(), track: "external-spv" as const };
    const db = fixture({ question: spvQuestion });
    await handleStartPracticeSession({ body: { track: "external-classic" } }, db.dependencies);
    const response = await handleGetNextPracticeQuestion({ sessionId }, db.dependencies);
    expect(response.status).toBe(404);
    expect(db.calls.issued).toBe(0);
  });
});
