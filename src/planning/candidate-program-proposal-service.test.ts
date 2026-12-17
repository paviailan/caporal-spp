import { describe, expect, it, vi } from "vitest";
import { createCandidateProgramProposalService } from "./candidate-program-proposal-service";
import type { CandidatePreparation } from "./candidate-account";

const candidateId = "10000000-0000-4000-8000-000000000001";
const proposalId = "20000000-0000-4000-8000-000000000001";
const diagnosticId = "30000000-0000-4000-8000-000000000001";
const preparation: CandidatePreparation = {
  id: "40000000-0000-4000-8000-000000000001", candidateId, track: "external-classic",
  status: "active", version: 2, createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z", targetExamDate: "2027-06-30",
  weeklyAvailability: [{ weekday: 1, minutes: 60 }, { weekday: 3, minutes: 60 }],
  weeklyTargetMinutes: 90, physicalPreparationEnabled: false
};
const diagnostic = {
  id: diagnosticId, track: "external-classic" as const,
  result: {
    track: "external-classic" as const, totalQuestions: 2, answeredQuestions: 2,
    correctAnswers: 1, accuracyPercent: 50, notice: "Diagnostic indicatif.",
    objectives: [{ objectiveId: "MATH-01-OBJ-01", chapterId: "MATH-01", questionCount: 2,
      answeredCount: 2, correctCount: 1, accuracyPercent: 50, evidence: "initial" as const }]
  }
};
function fixture(authenticated: string | null = candidateId, prep: CandidatePreparation | null = preparation) {
  const calls = { listPreparations: vi.fn().mockResolvedValue(prep ? [prep] : []),
    getProfile: vi.fn().mockResolvedValue({ id: candidateId, authUserId: candidateId }),
    getDiagnostic: vi.fn().mockResolvedValue(diagnostic),
    create: vi.fn().mockResolvedValue({ id: proposalId, status: "pending_approval" }),
    latest: vi.fn().mockResolvedValue(null), approve: vi.fn().mockResolvedValue({ id: proposalId, status: "approved" }) };
  const service = createCandidateProgramProposalService({
    authenticator: { async getAuthenticatedUserId() { return authenticated; } },
    accountRepository: { async withCandidateTransaction(_id: string, operation: (tx: unknown) => Promise<unknown>) {
      return operation({ getProfile: calls.getProfile, listPreparations: calls.listPreparations });
    } } as never,
    proposalRepository: {
      getLatestCompletedDiagnostic: calls.getDiagnostic, createProposal: calls.create,
      getLatestProposal: calls.latest, approveProposal: calls.approve
    },
    now: () => new Date("2026-12-17T12:00:00.000Z")
  });
  return { service, calls };
}
describe("candidate programme proposal service", () => {
  it("requires authentication before reading candidate data", async () => {
    const f = fixture(null);
    expect((await f.service.generateProposal()).status).toBe(401);
    expect(f.calls.getProfile).not.toHaveBeenCalled();
  });
  it("requires an active preparation with a future exam date", async () => {
    const f = fixture(candidateId, { ...preparation, targetExamDate: undefined });
    expect((await f.service.generateProposal()).status).toBe(409);
    expect(f.calls.getDiagnostic).not.toHaveBeenCalled();
  });
  it("requires a completed diagnostic for the active track", async () => {
    const f = fixture();
    f.calls.getDiagnostic.mockResolvedValue(null);
    expect((await f.service.generateProposal()).status).toBe(409);
    expect(f.calls.create).not.toHaveBeenCalled();
  });
  it("generates and persists a deterministic proposal from candidate availability and diagnostic", async () => {
    const f = fixture();
    const result = await f.service.generateProposal();
    expect(result.status).toBe(201);
    expect(f.calls.create).toHaveBeenCalledOnce();
    const input = f.calls.create.mock.calls[0][0];
    expect(input).toMatchObject({
      candidateId, preparationId: preparation.id, preparationVersion: preparation.version, diagnosticSessionId: diagnosticId,
      track: "external-classic",
      program: { track: "external-classic", startDate: "2026-12-17", examDate: "2027-06-30" }
    });
    expect(input.program.weeks.length).toBeGreaterThan(0);
  });
  it("does not accept malformed proposal IDs for approval", async () => {
    const f = fixture();
    expect((await f.service.approveProposal("not-a-uuid")).status).toBe(400);
    expect(f.calls.approve).not.toHaveBeenCalled();
  });
  it("delegates explicit candidate approval to the owner-scoped repository", async () => {
    const f = fixture();
    expect((await f.service.approveProposal(proposalId)).status).toBe(200);
    expect(f.calls.approve).toHaveBeenCalledWith(candidateId, proposalId);
  });
});
