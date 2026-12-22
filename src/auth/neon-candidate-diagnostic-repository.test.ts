import { describe, expect, it, vi } from "vitest";
import { createNeonCandidateDiagnosticRepository } from "./neon-candidate-diagnostic-repository";
import type { NeonCandidateClient, NeonCandidatePool } from "./neon-candidate-practice-repository";

const candidateId = "10000000-0000-4000-8000-000000000001";
const preparationId = "20000000-0000-4000-8000-000000000001";
const diagnosticId = "30000000-0000-4000-8000-000000000001";

function fixture(ownerExists = true) {
  const calls: { sql: string; params?: unknown[] }[] = [];
  const client = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      if (sql.includes('from auth."user"')) {
        return { rows: ownerExists ? [{ id: candidateId }] : [], rowCount: ownerExists ? 1 : 0 };
      }
      if (sql.includes("from app_private.candidate_preparations")) {
        return { rows: [{ id: preparationId, track: "external-classic" }], rowCount: 1 };
      }
      if (sql.includes("from app_private.candidate_diagnostics")) {
        return { rows: [{
          id: diagnosticId, candidate_id: candidateId, preparation_id: preparationId,
          track: "external-classic", catalog_version: "2026-12-04.1", status: "in-progress",
          created_at: "2026-12-01T10:00:00.000Z", updated_at: "2026-12-01T10:00:00.000Z",
          completed_at: null
        }], rowCount: 1 };
      }
      if (sql.includes("from app_private.questions q") && sql.includes("learning_objective_id")) {
        return { rows: [{ learning_objective_id: "MATH-01-OBJ-01", published_count: 2 }, { learning_objective_id: "MATH-01-OBJ-02", published_count: "1" }], rowCount: 2 };
      }
      if (sql.includes("from app_private.questions q")) {
        return { rows: [{ chapter_id: "MATH-01", published_count: 2 }, { chapter_id: "MATH-02", published_count: "1" }], rowCount: 2 };
      }
      if (sql.includes("from app_private.candidate_diagnostic_responses")) {
        return { rows: [{ chapter_id: "MATH-01", self_assessment_level: "beginner" }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    }),
    release: vi.fn()
  } as unknown as NeonCandidateClient;
  const pool = { connect: vi.fn(async () => client) } as unknown as NeonCandidatePool;
  return { repository: createNeonCandidateDiagnosticRepository(pool), calls, client, pool };
}

describe("Neon candidate diagnostic repository", () => {
  it("locks the authenticated account and scopes preparation, diagnostic and response reads", async () => {
    const db = fixture();
    const result = await db.repository.withCandidateTransaction(candidateId, async transaction => {
      const preparation = await transaction.getActivePreparation();
      expect(preparation).toEqual({ id: preparationId, track: "external-classic" });
      const diagnostic = await transaction.getActiveDiagnostic(preparation!.id);
      expect(diagnostic?.id).toBe(diagnosticId);
      return transaction.listResponses(diagnostic!.id);
    });

    expect(result).toEqual([{ chapterId: "MATH-01", level: "beginner" }]);
    expect(db.calls[0].sql).toBe("begin");
    expect(db.calls[1].sql).toContain('from auth."user" where id = $1::uuid for update');
    expect(db.calls[1].params).toEqual([candidateId]);
    for (const call of db.calls.filter(item => item.sql.includes("candidate_preparations")
      || item.sql.includes("candidate_diagnostics")
      || item.sql.includes("candidate_diagnostic_responses"))) {
      expect(call.params).toContain(candidateId);
    }
    expect(db.calls.at(-1)?.sql).toBe("commit");
    expect(db.client.release).toHaveBeenCalledOnce();
  });


  it("counts only published current-version questions and returns the authenticated active preparation track", async () => {
    const db = fixture();
    const result = await db.repository.getSnapshot(candidateId, "external-classic");

    expect(result).toEqual({
      activePreparationTrack: "external-classic",
      publishedQuestionCounts: { "MATH-01": 2, "MATH-02": 1 },
      publishedQuestionCountsByObjective: { "MATH-01-OBJ-01": 2, "MATH-01-OBJ-02": 1 }
    });
    expect(db.calls[0].sql).toBe("begin");
    expect(db.calls[1].sql).toContain('from auth."user" where id = $1::uuid for share');
    expect(db.calls[1].params).toEqual([candidateId]);
    expect(db.calls[2].sql).toContain("candidate_preparations");
    expect(db.calls[2].params).toEqual([candidateId]);
    expect(db.calls[3].sql).toContain("q.status = 'published'");
    expect(db.calls[3].sql).toContain("qv.version = q.current_version");
    expect(db.calls[3].params).toEqual(["external-classic"]);
    expect(db.calls[4].sql).toContain("q.learning_objective_id");
    expect(db.calls[4].sql).toContain("q.status = 'published'");
    expect(db.calls[4].sql).toContain("qv.version = q.current_version");
    expect(db.calls[4].params).toEqual(["external-classic"]);
    expect(db.calls.at(-1)?.sql).toBe("commit");
    expect(db.client.release).toHaveBeenCalledOnce();
  });

  it("rolls back when the authenticated account is missing", async () => {
    const db = fixture(false);
    await expect(db.repository.withCandidateTransaction(candidateId, transaction => transaction.getActivePreparation()))
      .rejects.toThrow("Authenticated candidate account was not found");
    expect(db.calls.map(call => call.sql)).toEqual([
      "begin",
      'select id from auth."user" where id = $1::uuid for update',
      "rollback"
    ]);
    expect(db.client.release).toHaveBeenCalledOnce();
  });
});
