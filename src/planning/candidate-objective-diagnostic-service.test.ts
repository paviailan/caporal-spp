import { describe, expect, it, vi } from "vitest";
import { createCandidateObjectiveDiagnosticService } from "./candidate-objective-diagnostic-service";
import { CandidateDiagnosticConflictError, CandidateDiagnosticNotFoundError } from "../auth/neon-candidate-diagnostic-session-repository";
const candidateId = "10000000-0000-4000-8000-000000000001";
const sessionId = "10000000-0000-4000-8000-000000000002";
const questionId = "10000000-0000-4000-8000-000000000003";
const selectedOptionId = "10000000-0000-4000-8000-000000000004";
function setup(id: string | null = candidateId) {
  const repository = {
    getActiveSession: vi.fn().mockResolvedValue(null), getLatestCompletedSession: vi.fn().mockResolvedValue(null),
    startPublishedSession: vi.fn(), submitAnswer: vi.fn(), completeSession: vi.fn(), getSession: vi.fn(), abandonSession: vi.fn()
  };
  return { repository, service: createCandidateObjectiveDiagnosticService({ authenticator: { getAuthenticatedUserId: async () => id }, repository }) };
}
describe("candidate objective diagnostic API service", () => {
  it("requires authentication for reads and mutations", async () => {
    const { service, repository } = setup(null);
    expect((await service.getDiagnostic()).status).toBe(401);
    expect((await service.performAction({action:"start"})).status).toBe(401);
    expect(repository.startPublishedSession).not.toHaveBeenCalled();
  });
  it("resumes active session without querying completed results", async () => {
    const { service, repository } = setup();
    repository.getActiveSession.mockResolvedValue({ id: sessionId });
    expect(await service.getDiagnostic()).toEqual({status:200,body:{data:{id:sessionId}}});
    expect(repository.getLatestCompletedSession).not.toHaveBeenCalled();
  });
  it("starts only from the server-owned bank; rejects forged candidate or answers", async () => {
    const { service, repository } = setup();
    expect((await service.performAction({action:"start",candidateId:"other"})).status).toBe(400);
    expect((await service.performAction({action:"start",questions:[]})).status).toBe(400);
    expect(repository.startPublishedSession).not.toHaveBeenCalled();
    await service.performAction({action:"start"});
    expect(repository.startPublishedSession).toHaveBeenCalledWith(candidateId);
  });
  it("passes only session-derived identity on an answer", async () => {
    const { service, repository } = setup();
    expect((await service.performAction({action:"answer",sessionId,questionId,selectedOptionId})).status).toBe(200);
    expect(repository.submitAnswer).toHaveBeenCalledWith({candidateId,sessionId,questionId,selectedOptionId});
    expect(repository.getSession).toHaveBeenCalledWith(candidateId,sessionId);
  });
  it("maps ownership failures and incomplete attempts to safe errors", async () => {
    const { service, repository } = setup();
    repository.submitAnswer.mockRejectedValue(new CandidateDiagnosticNotFoundError("Introuvable"));
    expect((await service.performAction({action:"answer",sessionId,questionId,selectedOptionId})).status).toBe(404);
    repository.completeSession.mockRejectedValue(new CandidateDiagnosticConflictError("Incomplet"));
    expect((await service.performAction({action:"complete",sessionId})).status).toBe(409);
  });
});
