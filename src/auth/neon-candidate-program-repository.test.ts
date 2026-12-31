import { describe, expect, it, vi } from "vitest";
import { createNeonCandidateProgramRepository } from "./neon-candidate-program-repository";
import type { NeonCandidateClient, NeonCandidatePool } from "./neon-candidate-practice-repository";

const candidateId = "10000000-0000-4000-8000-000000000001";
const preparationId = "20000000-0000-4000-8000-000000000002";
const programmeId = "30000000-0000-4000-8000-000000000003";
const now = "2026-12-31T12:00:00.000Z";
const sessions = Array.from({ length: 150 }, (_, index) => ({
  id: "session-" + index, date: "2027-01-02", title: "Révision " + index, type: "review", durationMinutes: 20
}));
function fixture(count = sessions.length, persistedSessions = sessions) {
  const calls: { sql: string; params?: unknown[] }[] = [];
  const client: NeonCandidateClient = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      if (sql.includes('from auth."user"')) return { rows: [{ id: candidateId }], rowCount: 1 };
      if (sql.includes("set status = 'approved'")) return {
        rows: [{
          id: programmeId, candidate_id: candidateId, preparation_id: preparationId, diagnostic_id: "diagnostic",
          track: "external-classic", plan_version: 1, catalog_version: "v1", start_date: "2027-01-01",
          target_exam_date: "2027-06-01", status: "approved", created_at: now, updated_at: now, approved_at: now,
          program_payload: { weeks: [{ sessions: persistedSessions }] }
        }], rowCount: 1
      };
      if (sql.includes("insert into app_private.candidate_program_session_states")) return { rows: [], rowCount: count };
      return { rows: [], rowCount: 0 };
    }),
    release: vi.fn()
  };
  const pool: NeonCandidatePool = { connect: vi.fn(async () => client) };
  return { repository: createNeonCandidateProgramRepository(pool), calls, client };
}
describe("Neon candidate programme approval", () => {
  it("queries only the completed objective result for the authenticated preparation, track and catalogue", async () => {
    const db = fixture();
    const result = await db.repository.withCandidateTransaction(candidateId, tx =>
      tx.getLatestCompletedObjectiveDiagnostic(preparationId, "external-classic", "v1"));
    expect(result).toBeNull();
    const read = db.calls.find(call => call.sql.includes("candidate_diagnostic_sessions"))!;
    expect(read.params).toEqual([candidateId, preparationId, "external-classic", "v1"]);
    expect(read.sql).toContain("preparation_id = $2::uuid");
    expect(read.sql).toContain("track_id = $3");
    expect(read.sql).toContain("catalog_version = $4");
    expect(read.sql).toContain("status = 'completed'");
    expect(read.sql).not.toContain("question_snapshot");
  });

  it("writes all session snapshots in one scoped insert and commits atomically", async () => {
    const db = fixture();
    const approved = await db.repository.withCandidateTransaction(candidateId, tx => tx.approveProgram(preparationId, programmeId, now));
    expect(approved.status).toBe("approved");
    const writes = db.calls.filter(call => call.sql.includes("insert into app_private.candidate_program_session_states"));
    expect(writes).toHaveLength(1);
    expect(writes[0].sql).toContain("jsonb_to_recordset");
    expect(writes[0].params?.slice(0, 2)).toEqual([programmeId, candidateId]);
    expect(JSON.parse(writes[0].params?.[2] as string)).toEqual(sessions.map(s => ({
      session_id: s.id, scheduled_date: s.date, title: s.title, session_type: s.type, duration_minutes: s.durationMinutes
    })));
    expect(writes[0].params?.[3]).toBe(now);
    expect(db.calls.at(-1)?.sql).toBe("commit");
    expect(db.client.release).toHaveBeenCalledOnce();
  });
  it("rolls back approval if the number of inserted states differs from the snapshot", async () => {
    const db = fixture(149);
    await expect(db.repository.withCandidateTransaction(candidateId, tx => tx.approveProgram(preparationId, programmeId, now)))
      .rejects.toThrow("Incomplete programme session snapshot");
    expect(db.calls.at(-1)?.sql).toBe("rollback");
    expect(db.client.release).toHaveBeenCalledOnce();
  });
  it("does not issue an insert for an empty programme", async () => {
    const db = fixture(0, []);
    await db.repository.withCandidateTransaction(candidateId, tx => tx.approveProgram(preparationId, programmeId, now));
    expect(db.calls.some(call => call.sql.includes("insert into app_private.candidate_program_session_states"))).toBe(false);
    expect(db.calls.at(-1)?.sql).toBe("commit");
  });
});
