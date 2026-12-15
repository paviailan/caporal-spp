import { describe, expect, it, vi } from "vitest";
import { createNeonCandidateDiagnosticRepository } from "./neon-candidate-diagnostic-repository";
import type { Pool } from "pg";

function fakePool(rows: Array<Array<Record<string, unknown>>>) {
  const query = vi.fn();
  rows.forEach(result => query.mockResolvedValueOnce({ rows: result, rowCount: result.length }));
  return { pool: { query } as unknown as Pick<Pool, "query">, query };
}
describe("Neon candidate diagnostic repository", () => {
  it("reads only published current-version question counts by chapter and learning objective for the requested track", async () => {
    const { pool, query } = fakePool([
      [{ track: "external-classic" }],
      [{ chapter_id: "MATH-01", published_count: 3 }, { chapter_id: "MATH-02", published_count: "2" }],
      [{ learning_objective_id: "MATH-01-OBJ-01", published_count: 2 }, { learning_objective_id: "MATH-01-OBJ-02", published_count: 1 }]
    ]);
    const result = await createNeonCandidateDiagnosticRepository(pool).getSnapshot("candidate-1", "external-classic");
    expect(result).toEqual({
      activePreparationTrack: "external-classic",
      publishedQuestionCounts: { "MATH-01": 3, "MATH-02": 2 },
      publishedQuestionCountsByObjective: { "MATH-01-OBJ-01": 2, "MATH-01-OBJ-02": 1 }
    });
    expect(query).toHaveBeenNthCalledWith(1, expect.stringContaining("candidate_preparations"), ["candidate-1"]);
    expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining("q.status = 'published'"), ["external-classic"]);
    expect(query.mock.calls[1][0]).toContain("qv.version = q.current_version");
    expect(query).toHaveBeenNthCalledWith(3, expect.stringContaining("q.learning_objective_id"), ["external-classic"]);
    expect(query.mock.calls[2][0]).toContain("qv.version = q.current_version");
  });
  it("returns an empty bank and no preparation rather than inventing coverage", async () => {
    const { pool } = fakePool([[], [], []]);
    const result = await createNeonCandidateDiagnosticRepository(pool).getSnapshot("candidate-2", "external-spv");
    expect(result).toEqual({
      activePreparationTrack: null,
      publishedQuestionCounts: {},
      publishedQuestionCountsByObjective: {}
    });
  });
  it("rejects malformed rows returned by PostgreSQL", async () => {
    const { pool } = fakePool([[{ track: "external-classic" }], [{ chapter_id: "", published_count: 1 }], []]);
    await expect(createNeonCandidateDiagnosticRepository(pool).getSnapshot("candidate-1", "external-classic"))
      .rejects.toThrow(/invalid diagnostic coverage ID/);
  });
});
