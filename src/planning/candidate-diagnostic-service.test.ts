import { describe, expect, it } from "vitest";
import { createCandidateDiagnosticService, type CandidateDiagnosticRecord, type CandidateDiagnosticRepository, type CandidateDiagnosticTransaction } from "./candidate-diagnostic-service";
import { buildCandidateDiagnosticBlueprint, type CandidateDiagnosticResponse } from "./candidate-diagnostic";

const userId = "10000000-0000-4000-8000-000000000001";
function fixture(authenticatedUserId: string | null = userId) {
  let active: CandidateDiagnosticRecord | null = null;
  let completed: CandidateDiagnosticRecord | null = null;
  let responses: CandidateDiagnosticResponse[] = [];
  let prep: { id: string; track: "external-classic" | "external-spv" } = { id: "20000000-0000-4000-8000-000000000001", track: "external-classic" };
  const calls = { transactions: 0, writes: 0 };
  const repository: CandidateDiagnosticRepository = {
    async withCandidateTransaction(candidateId, operation) {
      calls.transactions++;
      if (candidateId !== userId) throw new Error("candidate scope mismatch");
      const transaction: CandidateDiagnosticTransaction = {
        async getActivePreparation() { return prep; },
        async getActiveDiagnostic() { return active; },
        async getLatestCompletedDiagnostic() { return completed; },
        async listResponses() { return responses.map(response => ({ ...response })); },
        async createDiagnostic(diagnostic) { active = { ...diagnostic }; calls.writes++; },
        async upsertResponses(_id, next) {
          const map = new Map(responses.map(response => [response.chapterId, response]));
          for (const response of next) map.set(response.chapterId, response);
          responses = [...map.values()]; calls.writes++;
        },
        async completeDiagnostic(_id, updatedAt) {
          if (!active) throw new Error("missing diagnostic");
          active = { ...active, status: "completed", completedAt: updatedAt, updatedAt };
          completed = active; calls.writes++;
          const result = active; active = null; return result;
        }
      };
      return operation(transaction);
    }
  };
  const service = createCandidateDiagnosticService({
    authenticator: { async getAuthenticatedUserId() { return authenticatedUserId; } },
    repository
  });
  return { service, calls, setPrep: (track: "external-classic" | "external-spv") => { prep = { ...prep, track }; } };
}
function allResponses() {
  const blueprint = buildCandidateDiagnosticBlueprint("external-classic");
  return blueprint.domains.flatMap(domain => domain.chapters.map(chapter => ({ chapterId: chapter.id, level: "developing" as const })));
}

describe("candidate diagnostic service", () => {
  it("requires authentication before repository access", async () => {
    const db = fixture(null);
    expect((await db.service.getDiagnostic()).status).toBe(401);
    expect((await db.service.saveDiagnostic({ complete: false, responses: [] })).status).toBe(401);
    expect(db.calls.transactions).toBe(0);
  });
  it("saves a draft and completes only after all chapters are answered", async () => {
    const db = fixture();
    const responses = allResponses();
    expect((await db.service.saveDiagnostic({ complete: false, responses: responses.slice(0, 2) })).status).toBe(200);
    expect((await db.service.saveDiagnostic({ complete: true, responses })).status).toBe(201);
    const result = await db.service.getDiagnostic();
    expect(result.status).toBe(200);
    expect(db.calls.writes).toBe(4);
  });
  it("rejects forged fields and incomplete completion", async () => {
    const db = fixture();
    expect((await db.service.saveDiagnostic({ complete: true, responses: allResponses().slice(1) })).status).toBe(400);
    expect((await db.service.saveDiagnostic({ complete: false, candidateId: "victim", responses: [] })).status).toBe(400);
  });
  it("keeps the active preparation track server-side", async () => {
    const db = fixture();
    db.setPrep("external-spv");
    const result = await db.service.getDiagnostic();
    expect(result.status).toBe(200);
    expect((result.body as { data: { track: string } }).data.track).toBe("external-spv");
  });
});
