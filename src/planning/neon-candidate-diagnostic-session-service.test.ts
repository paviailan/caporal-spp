import { describe, expect, it, vi } from "vitest";
import { createNeonCandidateDiagnosticSessionService } from "./neon-candidate-diagnostic-session-service";
import type { DiagnosticQuestionCandidate } from "./diagnostic-session";

const userId = "10000000-0000-4000-8000-000000000001";
const qid = "20000000-0000-4000-8000-000000000001";
const option = "30000000-0000-4000-8000-000000000001";
const question: DiagnosticQuestionCandidate = {
  id: qid, version: 1, track: "external-classic", chapterId: "MATH-01",
  objectiveId: "MATH-01-OBJ-01", difficulty: 1, prompt: "Question ?",
  options: [{ id: option, text: "Réponse" }, { id: "30000000-0000-4000-8000-000000000002", text: "Autre" }],
  correctOptionId: option, explanation: "Explication privée."
};
function fixture(authenticated: string | null = userId, ready = true) {
  const calls = { start: vi.fn(), active: vi.fn(), get: vi.fn(), answer: vi.fn(), complete: vi.fn(), abandon: vi.fn(), bank: vi.fn() };
  calls.start.mockResolvedValue({ id: "session" });
  calls.active.mockResolvedValue(null);
  calls.get.mockResolvedValue({ id: "session" });
  calls.answer.mockResolvedValue({ answeredCount: 1, totalQuestions: 1 });
  calls.complete.mockResolvedValue({ accuracyPercent: 100 });
  calls.abandon.mockResolvedValue(undefined);
  calls.bank.mockResolvedValue([question]);
  const service = createNeonCandidateDiagnosticSessionService({
    authenticator: { async getAuthenticatedUserId() { return authenticated; } },
    readinessService: { async getReadiness() { return { status: 200, body: { data: { ready } } }; } },
    bankRepository: { listPublishedQuestions: calls.bank },
    sessionRepository: {
      startSession: calls.start, getActiveSession: calls.active, getSession: calls.get,
      submitAnswer: calls.answer, completeSession: calls.complete, abandonSession: calls.abandon
    }
  });
  return { service, calls };
}
describe("candidate initial diagnostic session service", () => {
  it("requires authentication and never accepts a candidate ID from input", async () => {
    const f = fixture(null);
    expect((await f.service.startSession("external-classic")).status).toBe(401);
    expect(f.calls.start).not.toHaveBeenCalled();
  });
  it("does not resume an active diagnostic from another exam track", async () => {
    const f = fixture();
    f.calls.active.mockResolvedValue({ id: "session", track: "external-spv" });
    expect((await f.service.startSession("external-classic")).status).toBe(409);
    expect(f.calls.bank).not.toHaveBeenCalled();
    expect(f.calls.start).not.toHaveBeenCalled();
  });
  it("blocks starting when the editorial bank is not ready", async () => {
    const f = fixture(userId, false);
    expect((await f.service.startSession("external-classic")).status).toBe(409);
    expect(f.calls.bank).not.toHaveBeenCalled();
    expect(f.calls.start).not.toHaveBeenCalled();
  });
  it("creates a balanced diagnostic from the published bank and keeps answer keys server-side", async () => {
    const f = fixture();
    const result = await f.service.startSession("external-classic");
    expect(result.status).toBe(201);
    expect(f.calls.start).toHaveBeenCalledOnce();
    expect(f.calls.start.mock.calls[0][0]).toBe(userId);
    expect(f.calls.start.mock.calls[0][1]).toBe("external-classic");
    expect(f.calls.start.mock.calls[0][2][0]).toMatchObject({ correctOptionId: option, explanation: "Explication privée." });
  });
  it("validates track and response payload before repository access", async () => {
    const f = fixture();
    expect((await f.service.startSession("internal")).status).toBe(400);
    expect((await f.service.submitAnswer("bad-id", {})).status).toBe(400);
    expect((await f.service.submitAnswer("40000000-0000-4000-8000-000000000001", { questionId: qid, selectedOptionId: "------------------------------------" })).status).toBe(400);
    expect(f.calls.answer).not.toHaveBeenCalled();
  });
  it("scopes answer, retrieval, completion and abandonment to authenticated user", async () => {
    const f = fixture();
    const sessionId = "40000000-0000-4000-8000-000000000001";
    expect((await f.service.getSession(sessionId)).status).toBe(200);
    expect((await f.service.submitAnswer(sessionId, { questionId: qid, selectedOptionId: option })).status).toBe(200);
    expect((await f.service.completeSession(sessionId)).status).toBe(200);
    expect((await f.service.abandonSession(sessionId)).status).toBe(200);
    expect(f.calls.get).toHaveBeenCalledWith(userId, sessionId);
    expect(f.calls.answer).toHaveBeenCalledWith({ candidateId: userId, sessionId, questionId: qid, selectedOptionId: option });
    expect(f.calls.complete).toHaveBeenCalledWith(userId, sessionId);
    expect(f.calls.abandon).toHaveBeenCalledWith(userId, sessionId);
  });
});
