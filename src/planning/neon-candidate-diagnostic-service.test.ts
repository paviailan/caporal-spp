import { describe, expect, it } from "vitest";
import { createNeonCandidateDiagnosticService } from "./neon-candidate-diagnostic-service";
import { getTrackPedagogicalCatalog } from "./catalog";
import type { CandidateDiagnosticReadinessRepository } from "../auth/neon-candidate-diagnostic-repository";

function fixture(userId: string | null, track: "external-classic" | "external-spv" | null = "external-classic", allChaptersCovered = false) {
  let requestedCandidateId = "";
  const repository: CandidateDiagnosticReadinessRepository = {
    async getSnapshot(candidateId, examTrack) {
      requestedCandidateId = candidateId;
      const publishedQuestionCounts: Record<string, number> = examTrack === "external-classic"
        ? (allChaptersCovered
          ? Object.fromEntries(getTrackPedagogicalCatalog(examTrack).domains.flatMap(domain => domain.chapters.map(chapter => [chapter.id, 2])))
          : { "MATH-01": 2 })
        : {};
      const publishedQuestionCountsByObjective: Record<string, number> = examTrack === "external-classic"
        ? { "MATH-01-OBJ-01": 1 } : {};
      return { activePreparationTrack: track, publishedQuestionCounts, publishedQuestionCountsByObjective };
    }
  };
  return {
    service: createNeonCandidateDiagnosticService({
      authenticator: { async getAuthenticatedUserId() { return userId; } },
      repository
    }),
    get requestedCandidateId() { return requestedCandidateId; }
  };
}
describe("candidate diagnostic readiness service", () => {
  it("rejects invalid tracks before accessing the repository", async () => {
    const f = fixture("10000000-0000-4000-8000-000000000001");
    expect((await f.service.getReadiness("admin")).status).toBe(400);
    expect(f.requestedCandidateId).toBe("");
  });
  it("requires a trusted authenticated user and never accepts a candidate ID from input", async () => {
    const f = fixture(null);
    expect((await f.service.getReadiness("external-classic")).status).toBe(401);
    expect(f.requestedCandidateId).toBe("");
  });
  it("checks only the authenticated candidate's active preparation and returns chapter coverage", async () => {
    const f = fixture("10000000-0000-4000-8000-000000000001");
    const result = await f.service.getReadiness("external-classic");
    expect(result.status).toBe(200);
    if (result.status !== 200) return;
    expect(result.body.data.ready).toBe(false);
    expect(result.body.data.blockingChapterIds).toContain("MATH-02");
    expect(result.body.data.objectiveBlueprint.ready).toBe(false);
    expect(result.body.data.objectiveBlueprint.blockingObjectiveIds).toContain("MATH-01-OBJ-02");
    expect(f.requestedCandidateId).toBe("10000000-0000-4000-8000-000000000001");
  });
  it("blocks effective readiness when every chapter is covered but at least one objective is not", async () => {
    const f = fixture("10000000-0000-4000-8000-000000000001", "external-classic", true);
    const result = await f.service.getReadiness("external-classic");
    expect(result.status).toBe(200);
    if (result.status !== 200) return;
    expect(result.body.data.chapterReadinessReady).toBe(true);
    expect(result.body.data.objectiveReadinessReady).toBe(false);
    expect(result.body.data.ready).toBe(false);
  });
  it("rejects a diagnostic for a different track than the active preparation", async () => {
    const f = fixture("10000000-0000-4000-8000-000000000001");
    expect((await f.service.getReadiness("external-spv")).status).toBe(409);
  });
  it("requires a candidate preparation before exposing readiness", async () => {
    const f = fixture("10000000-0000-4000-8000-000000000001", null);
    expect((await f.service.getReadiness("external-classic")).status).toBe(409);
  });
});
