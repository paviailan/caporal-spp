import { describe, expect, it } from "vitest";
import { createCandidateProgramService, type CandidateProgramRecord, type CandidateProgramRepository, type CandidateProgramTransaction } from "./candidate-program-service";
import { buildCandidateDiagnosticBlueprint } from "./candidate-diagnostic";
import type { CandidatePreparation } from "./candidate-account";
import type { CandidateDiagnosticRecord } from "./candidate-diagnostic-service";

const candidateId = "10000000-0000-4000-8000-000000000001";
const preparation: CandidatePreparation = {
  id: "20000000-0000-4000-8000-000000000001", candidateId,
  track: "external-classic", status: "active",
  createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-01T10:00:00.000Z", version: 1,
  targetExamDate: "2027-06-20",
  weeklyAvailability: [{ weekday: 1, minutes: 60 }, { weekday: 3, minutes: 60 }, { weekday: 6, minutes: 90 }],
  weeklyTargetMinutes: 120, physicalPreparationEnabled: false
};
const blueprint = buildCandidateDiagnosticBlueprint(preparation.track);
const responses = blueprint.domains.flatMap(domain => domain.chapters.map(chapter => ({
  chapterId: chapter.id, level: chapter.importance >= 4 ? "beginner" as const : "comfortable" as const
})));
const diagnostic: CandidateDiagnosticRecord = {
  id: "30000000-0000-4000-8000-000000000001", candidateId, preparationId: preparation.id,
  track: preparation.track, catalogVersion: blueprint.catalogVersion, status: "completed",
  createdAt: "2026-12-02T10:00:00.000Z", updatedAt: "2026-12-02T10:10:00.000Z",
  completedAt: "2026-12-02T10:10:00.000Z"
};
function fixture(authenticatedUserId: string | null = candidateId) {
  let proposed: CandidateProgramRecord | null = null;
  let approved: CandidateProgramRecord | null = null;
  const history: CandidateProgramRecord[] = [];
  let activePreparation = { ...preparation };
  const calls = { transactions: 0, inserts: 0, approvals: 0, rejections: 0 };
  const repository: CandidateProgramRepository = {
    async withCandidateTransaction(candidate, operation) {
      calls.transactions++;
      if (candidate !== candidateId) throw new Error("candidate scope mismatch");
      const transaction: CandidateProgramTransaction = {
        async getActivePreparation() { return activePreparation; },
        async getLatestCompletedDiagnostic() { return diagnostic; },
        async listDiagnosticResponses() { return responses; },
        async getProposedProgram() { return proposed; },
        async getApprovedProgram() { return approved; },
        async listProgramHistory() { return [...history].sort((a,b) => b.planVersion-a.planVersion); },
        async getNextPlanVersion() { return history.length + 1; },
        async insertProgram(program) { proposed = { ...program }; history.push(proposed); calls.inserts++; },
        async approveProgram(_preparationId, programId, updatedAt) {
          if (!proposed || proposed.id !== programId) throw new Error("Stale programme proposal not found");
          if (approved) {
            approved = { ...approved, status: "archived", updatedAt };
            const old = history.find(item => item.id === approved?.id);
            if (old) Object.assign(old, approved);
          }
          approved = { ...proposed, status: "approved", approvedAt: updatedAt, updatedAt };
          proposed = null; Object.assign(history.find(item => item.id === programId)!, approved);
          calls.approvals++; return approved;
        },
        async rejectProgram(_preparationId, programId, updatedAt) {
          if (!proposed || proposed.id !== programId) throw new Error("Stale programme proposal not found");
          const rejected = { ...proposed, status: "rejected" as const, updatedAt };
          Object.assign(history.find(item => item.id === programId)!, rejected);
          proposed = null; calls.rejections++; return rejected;
        }
      };
      return operation(transaction);
    }
  };
  const service = createCandidateProgramService({
    authenticator: { async getAuthenticatedUserId() { return authenticatedUserId; } },
    repository,
    today: () => "2026-12-14"
  });
  return { service, calls, setPreparation(value: CandidatePreparation) { activePreparation = value; }, getProposed: () => proposed, getApproved: () => approved, history };
}

describe("candidate initial programme service", () => {
  it("requires authentication before reading or writing", async () => {
    const db = fixture(null);
    expect((await db.service.getProgram()).status).toBe(401);
    expect((await db.service.generateProposal({})).status).toBe(401);
    expect((await db.service.decideProposal({ programId: diagnostic.id, decision: "approve" })).status).toBe(401);
    expect(db.calls.transactions).toBe(0);
  });
  it("generates and persists a proposed programme from the completed self-assessment", async () => {
    const db = fixture();
    const result = await db.service.generateProposal({});
    expect(result.status).toBe(201);
    expect(db.getProposed()).toMatchObject({
      candidateId, preparationId: preparation.id, diagnosticId: diagnostic.id,
      track: "external-classic", status: "proposed", planVersion: 1, targetExamDate: "2027-06-20"
    });
    expect(db.getProposed()?.program.weeks.length).toBeGreaterThan(10);
    expect(db.getApproved()).toBeNull();
    expect((await db.service.getProgram()).status).toBe(200);
  });
  it("requires an exam date when onboarding did not supply one", async () => {
    const db = fixture();
    db.setPreparation({ ...preparation, targetExamDate: undefined });
    expect((await db.service.generateProposal({})).status).toBe(409);
    expect((await db.service.generateProposal({ targetExamDate: "2027-06-20" })).status).toBe(201);
  });
  it("rejects forged fields, invalid dates and duplicate pending proposals", async () => {
    const db = fixture();
    expect((await db.service.generateProposal({ track: "external-spv" })).status).toBe(400);
    expect((await db.service.generateProposal({ targetExamDate: "2027-02-30" })).status).toBe(400);
    expect((await db.service.generateProposal({})).status).toBe(201);
    expect((await db.service.generateProposal({})).status).toBe(409);
  });
  it("requires the completed diagnostic and uses the active preparation track", async () => {
    const db = fixture();
    db.setPreparation({ ...preparation, track: "external-spv" });
    const result = await db.service.generateProposal({});
    expect(result.status).toBe(409); // classic diagnostic cannot be used for SPV
  });
  it("requires explicit approval and preserves the previous approved programme as history", async () => {
    const db = fixture();
    const first = await db.service.generateProposal({});
    const firstProgram = db.getProposed()!;
    const approved = await db.service.decideProposal({ programId: firstProgram.id, decision: "approve" });
    expect(approved.status).toBe(200);
    expect(db.getApproved()?.status).toBe("approved");
    expect(db.getProposed()).toBeNull();
    db.setPreparation({ ...preparation, targetExamDate: "2027-07-20" });
    const second = await db.service.generateProposal({});
    expect(second.status).toBe(201);
    const secondProgram = db.getProposed()!;
    await db.service.decideProposal({ programId: secondProgram.id, decision: "approve" });
    expect(db.getApproved()?.id).toBe(secondProgram.id);
    expect(db.history.find(item => item.id === firstProgram.id)?.status).toBe("archived");
  });
  it("allows a candidate to reject a proposal without changing an approved programme", async () => {
    const db = fixture();
    await db.service.generateProposal({});
    const first = db.getProposed()!;
    await db.service.decideProposal({ programId: first.id, decision: "approve" });
    db.setPreparation({ ...preparation, targetExamDate: "2027-07-20" });
    await db.service.generateProposal({});
    const second = db.getProposed()!;
    const rejected = await db.service.decideProposal({ programId: second.id, decision: "reject" });
    expect(rejected.status).toBe(200);
    expect(db.getApproved()?.id).toBe(first.id);
    expect(db.history.find(item => item.id === second.id)?.status).toBe("rejected");
  });
});
