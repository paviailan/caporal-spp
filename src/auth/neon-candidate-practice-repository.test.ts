import { describe, expect, it, vi } from "vitest";
import {
  CandidatePracticeConflictError,
  createNeonCandidatePracticeRepository,
  type NeonCandidateClient,
  type NeonCandidatePool
} from "./neon-candidate-practice-repository";

const candidateId = "20000000-0000-4000-8000-000000000002";

function poolFor(activeTrack: string | null) {
  const calls: { sql: string; values?: unknown[] }[] = [];
  const query = vi.fn(async (sql: string, values?: unknown[]) => {
    calls.push({ sql, values });
    if (sql.includes("from app_private.candidate_preparations")) {
      return { rows: activeTrack ? [{ track: activeTrack }] : [], rowCount: activeTrack ? 1 : 0 };
    }
    if (sql.includes("from app_private.exam_tracks")) {
      return { rows: [{ id: "external-classic" }], rowCount: 1 };
    }
    if (sql.includes("insert into app_private.practice_sessions")) {
      return { rows: [{
        id: "20000000-0000-4000-8000-000000000010",
        track_id: "external-classic",
        status: "active",
        started_at: "2026-12-15T06:00:00.000Z"
      }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  });
  const client: NeonCandidateClient = { query, release: vi.fn() };
  const pool: NeonCandidatePool = { connect: vi.fn(async () => client) };
  return { pool, calls, query, client };
}

describe("Neon candidate practice repository — active preparation guard", () => {
  it("does not start QCM practice when onboarding has no active preparation", async () => {
    const db = poolFor(null);
    const repository = createNeonCandidatePracticeRepository(db.pool);
    await expect(repository.startSession(candidateId, "external-classic"))
      .rejects.toBeInstanceOf(CandidatePracticeConflictError);
    expect(db.calls.map(call => call.sql)).toContainEqual(
      expect.stringContaining("candidate_preparations")
    );
    expect(db.calls.some(call => call.sql.includes("insert into app_private.practice_sessions"))).toBe(false);
    expect(db.calls.at(-1)?.sql).toBe("rollback");
    expect(db.client.release).toHaveBeenCalledOnce();
  });

  it("rejects a requested track that differs from the active preparation", async () => {
    const db = poolFor("external-spv");
    const repository = createNeonCandidatePracticeRepository(db.pool);
    await expect(repository.startSession(candidateId, "external-classic"))
      .rejects.toBeInstanceOf(CandidatePracticeConflictError);
    expect(db.calls.some(call => call.sql.includes("from app_private.exam_tracks"))).toBe(false);
    expect(db.calls.some(call => call.sql.includes("insert into app_private.practice_sessions"))).toBe(false);
  });

  it("starts a session only for the candidate's active preparation track", async () => {
    const db = poolFor("external-classic");
    const repository = createNeonCandidatePracticeRepository(db.pool);
    const session = await repository.startSession(candidateId, "external-classic");
    expect(session).toMatchObject({
      id: "20000000-0000-4000-8000-000000000010",
      track: "external-classic",
      status: "active"
    });
    expect(db.calls.some(call => call.sql.includes("insert into app_private.practice_sessions"))).toBe(true);
    expect(db.calls.at(-1)?.sql).toBe("commit");
    expect(db.client.release).toHaveBeenCalledOnce();
  });
});
function poolWithQuery(handler: (sql: string, values?: unknown[]) => { rows: Record<string, unknown>[]; rowCount: number | null }) {
  const queries: string[] = [];
  const release = vi.fn();
  const client: NeonCandidateClient = {
    async query(sql, values) {
      queries.push(sql);
      return handler(sql, values);
    },
    release
  };
  const pool: NeonCandidatePool = { async connect() { return client; } };
  return { pool, queries, release };
}

describe("Neon candidate practice publication guard", () => {
  it("consumes pending deliveries after a question leaves published status", async () => {
    const db = poolWithQuery(sql => {
      if (sql === "begin" || sql === "commit" || sql === "rollback") return { rows: [], rowCount: 0 };
      if (sql.includes("select id, track_id, status from app_private.practice_sessions")) {
        return { rows: [{ id: "20000000-0000-4000-8000-000000000010", track_id: "external-classic", status: "active" }], rowCount: 1 };
      }
      if (sql.includes("select iq.delivery_token")) return { rows: [], rowCount: 0 };
      if (sql.includes("select q.id as question_id")) return { rows: [], rowCount: 0 };
      return { rows: [], rowCount: 0 };
    });
    const repository = createNeonCandidatePracticeRepository(db.pool);

    const result = await repository.issueNextQuestion(
      "20000000-0000-4000-8000-000000000002",
      "20000000-0000-4000-8000-000000000010"
    );

    expect(result).toBeNull();
    expect(db.queries.some(sql => sql.includes("q.status <> 'published'"))).toBe(true);
    expect(db.queries.some(sql => sql.includes("q.status = 'published'"))).toBe(true);
    expect(db.release).toHaveBeenCalledOnce();
  });

  it("rejects an answer if the issued question is no longer published", async () => {
    const db = poolWithQuery(sql => {
      if (sql === "begin" || sql === "commit" || sql === "rollback") return { rows: [], rowCount: 0 };
      if (sql.includes("pg_advisory_xact_lock")) return { rows: [], rowCount: 0 };
      if (sql.includes("where pa.candidate_id")) return { rows: [], rowCount: 0 };
      if (sql.includes("select id, status from app_private.practice_sessions")) {
        return { rows: [{ id: "20000000-0000-4000-8000-000000000010", status: "active" }], rowCount: 1 };
      }
      if (sql.includes("select iq.id, iq.question_id")) {
        return { rows: [{
          id: "20000000-0000-4000-8000-000000000030",
          question_id: "20000000-0000-4000-8000-000000000020",
          question_version: 1,
          consumed_at: null,
          track_id: "external-classic",
          chapter_id: "math-arithmetic-addition",
          question_status: "update_needed"
        }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });
    const repository = createNeonCandidatePracticeRepository(db.pool);

    await expect(repository.submitAnswer({
      candidateId: "20000000-0000-4000-8000-000000000002",
      sessionId: "20000000-0000-4000-8000-000000000010",
      deliveryToken: "20000000-0000-4000-8000-000000000011",
      selectedOptionId: "20000000-0000-4000-8000-000000000012",
      idempotencyKey: "20000000-0000-4000-8000-000000000013"
    })).rejects.toBeInstanceOf(CandidatePracticeConflictError);

    expect(db.queries.some(sql => sql.includes("q.status as question_status"))).toBe(true);
    expect(db.release).toHaveBeenCalledOnce();
  });
});

