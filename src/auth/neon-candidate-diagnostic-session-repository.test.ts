import { describe, expect, it, vi } from "vitest";
import {
  createNeonCandidateDiagnosticSessionRepository,
  CandidateDiagnosticConflictError,
  CandidateDiagnosticValidationError,
  type DiagnosticPool
} from "./neon-candidate-diagnostic-session-repository";
import type { DiagnosticQuestionCandidate } from "../planning/diagnostic-session";
import { getTrackPedagogicalCatalog } from "../planning/catalog";

const candidateId = "10000000-0000-4000-8000-000000000001";
const preparationId = "50000000-0000-4000-8000-000000000001";
const catalogVersion = getTrackPedagogicalCatalog("external-classic").version;
const sessionId = "20000000-0000-4000-8000-000000000001";
const questionId = "30000000-0000-4000-8000-000000000001";
const optionA = "40000000-0000-4000-8000-000000000001";
const optionB = "40000000-0000-4000-8000-000000000002";
const question: DiagnosticQuestionCandidate = {
  id: questionId, version: 1, track: "external-classic", chapterId: "MATH-01",
  objectiveId: "MATH-01-OBJ-01", difficulty: 1, prompt: "Question ?",
  options: [{ id: optionA, text: "A" }, { id: optionB, text: "B" }],
  correctOptionId: optionA, explanation: "Explication."
};

function poolWith(results: Array<Record<string, unknown>[]>) {
  const query = vi.fn();
  query.mockResolvedValueOnce({ rows: [], rowCount: null }); // begin
  for (const rows of results) query.mockResolvedValueOnce({ rows, rowCount: rows.length });
  query.mockResolvedValueOnce({ rows: [], rowCount: null }); // commit
  const client = { query, release: vi.fn() };
  return { pool: { connect: vi.fn().mockResolvedValue(client) } as unknown as DiagnosticPool, query, client };
}

describe("Neon candidate diagnostic session repository", () => {
  it("creates a server-side snapshot only for the candidate's active preparation track", async () => {
    const { pool, query, client } = poolWith([
      [{ track: "external-classic", id: preparationId }],
      [{
        id: sessionId, track_id: "external-classic", status: "active",
        question_snapshot: [question], result_snapshot: null,
        started_at: new Date("2026-12-17T06:00:00.000Z"), completed_at: null
      }]
    ]);
    const result = await createNeonCandidateDiagnosticSessionRepository(pool)
      .startSession(candidateId, "external-classic", [question]);
    expect(result.questions[0]).not.toHaveProperty("correctOptionId");
    expect(result.questions[0]).not.toHaveProperty("explanation");
    expect(query).toHaveBeenNthCalledWith(2, expect.stringContaining("candidate_preparations"), [candidateId]);
    expect(query.mock.calls[2][1]).toEqual([candidateId, "external-classic", JSON.stringify([question]), preparationId, catalogVersion]);
    expect(client.release).toHaveBeenCalledOnce();
  });

  it("rejects question snapshots containing another exam track", async () => {
    const { pool } = poolWith([]);
    await expect(createNeonCandidateDiagnosticSessionRepository(pool)
      .startSession(candidateId, "external-classic", [{ ...question, track: "external-spv" }]))
      .rejects.toBeInstanceOf(CandidateDiagnosticValidationError);
  });

  it("rejects a diagnostic bank that does not match the candidate preparation before inserting", async () => {
    const { pool, query } = poolWith([[{ track: "external-spv" }]]);
    await expect(createNeonCandidateDiagnosticSessionRepository(pool)
      .startSession(candidateId, "external-classic", [question]))
      .rejects.toBeInstanceOf(CandidateDiagnosticConflictError);
    expect(query).toHaveBeenCalledTimes(3); // begin, preparation, rollback
    expect(query.mock.calls.some(call => String(call[0]).includes("insert into app_private.candidate_diagnostic_sessions"))).toBe(false);
  });

  it("does not open a published assessment when coverage is incomplete", async () => {
    const { pool, query } = poolWith([[{ id: candidateId }], [{ track: "external-classic", id: preparationId }], [], []]);
    await expect(createNeonCandidateDiagnosticSessionRepository(pool).startPublishedSession(candidateId))
      .rejects.toBeInstanceOf(CandidateDiagnosticConflictError);
    expect(query.mock.calls[4][0]).toContain("q.status = 'published'");
    expect(query.mock.calls[4][0]).toContain("qv.version = q.current_version");
    expect(query.mock.calls.some(call => String(call[0]).includes("insert into app_private.candidate_diagnostic_sessions"))).toBe(false);
  });

  it("resumes a published session rather than creating duplicate sessions", async () => {
    const { pool, query } = poolWith([[{ id: candidateId }], [{ track: "external-classic", id: preparationId }], [{
      id: sessionId, track_id: "external-classic", status: "active", question_snapshot: [question],
      started_at: new Date("2026-12-17T06:00:00.000Z")
    }], []]);
    const result = await createNeonCandidateDiagnosticSessionRepository(pool).startPublishedSession(candidateId);
    expect(result.id).toBe(sessionId);
    expect(result.questions[0]).not.toHaveProperty("correctOptionId");
    expect(query.mock.calls.some(call => String(call[0]).includes("insert into app_private.candidate_diagnostic_sessions"))).toBe(false);
  });

  it("does not resume an active diagnostic from another preparation of the same track", async () => {
    const { pool, query } = poolWith([[{ id: candidateId }], [{ track: "external-classic", id: preparationId }], [{
      id: sessionId, track_id: "external-classic", preparation_id: "other", status: "active"
    }]]);
    await expect(createNeonCandidateDiagnosticSessionRepository(pool).startPublishedSession(candidateId))
      .rejects.toBeInstanceOf(CandidateDiagnosticConflictError);
    expect(query.mock.calls.some(call => String(call[0]).includes("insert into app_private.candidate_diagnostic_sessions"))).toBe(false);
  });

  it("requires all answers before storing a final diagnostic score", async () => {
    const { pool, query } = poolWith([[{
      id: sessionId, track_id: "external-classic", status: "active", question_snapshot: [question]
    }], []]);
    await expect(createNeonCandidateDiagnosticSessionRepository(pool).completeSession(candidateId, sessionId))
      .rejects.toBeInstanceOf(CandidateDiagnosticConflictError);
    expect(query.mock.calls.some(call => String(call[0]).includes("result_snapshot ="))).toBe(false);
  });

  it("records an answer only once and keeps the answer out of practice-attempt tables", async () => {
    const { pool, query } = poolWith([
      [{
        id: sessionId, track_id: "external-classic", status: "active",
        question_snapshot: [question]
      }],
      [],
      [],
      [{ answered_count: 1 }]
    ]);
    const result = await createNeonCandidateDiagnosticSessionRepository(pool).submitAnswer({
      candidateId, sessionId, questionId, selectedOptionId: optionB
    });
    expect(result).toEqual({ answeredCount: 1, totalQuestions: 1 });
    expect(query.mock.calls.some(call => String(call[0]).includes("practice_attempts"))).toBe(false);
    expect(query.mock.calls.some(call => String(call[0]).includes("candidate_diagnostic_answers"))).toBe(true);
  });

  it("rejects invalid options and prevents changing an already saved answer", async () => {
    const invalid = poolWith([[
      { id: sessionId, track_id: "external-classic", status: "active", question_snapshot: [question] }
    ]]);
    await expect(createNeonCandidateDiagnosticSessionRepository(invalid.pool).submitAnswer({
      candidateId, sessionId, questionId, selectedOptionId: "not-an-option"
    })).rejects.toBeInstanceOf(CandidateDiagnosticValidationError);

    const changed = poolWith([
      [{ id: sessionId, track_id: "external-classic", status: "active", question_snapshot: [question] }],
      [{ selected_option_id: optionA }]
    ]);
    await expect(createNeonCandidateDiagnosticSessionRepository(changed.pool).submitAnswer({
      candidateId, sessionId, questionId, selectedOptionId: optionB
    })).rejects.toBeInstanceOf(CandidateDiagnosticConflictError);
  });

  it("finds the active diagnostic for resume using the authenticated candidate ID", async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [{
        id: sessionId, track_id: "external-classic", status: "active",
        question_snapshot: [question], result_snapshot: null,
        started_at: new Date("2026-12-17T06:00:00.000Z"), completed_at: null
      }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ question_id: questionId, selected_option_id: optionB }], rowCount: 1 });
    const client = { query, release: vi.fn() };
    const pool = { connect: vi.fn().mockResolvedValue(client) } as unknown as DiagnosticPool;
    const result = await createNeonCandidateDiagnosticSessionRepository(pool).getActiveSession(candidateId);
    expect(result?.id).toBe(sessionId);
    expect(result?.answers).toEqual([{ questionId, selectedOptionId: optionB }]);
    expect(query.mock.calls[0][0]).toContain("candidate_id = $1::uuid");
    expect(query.mock.calls[0][1]).toEqual([candidateId]);
  });

  it("abandons only an active session owned by the candidate", async () => {
    const { pool, query } = poolWith([[{ id: sessionId }]]);
    await createNeonCandidateDiagnosticSessionRepository(pool).abandonSession(candidateId, sessionId);
    expect(query.mock.calls[1][0]).toContain("candidate_id = $2::uuid");
    expect(query.mock.calls[1][1]).toEqual([sessionId, candidateId]);
    expect(query.mock.calls[1][0]).toContain("status = 'active'");
  });

  it("uses candidate ownership in every session lookup", async () => {
    const { pool, query } = poolWith([[]]);
    await expect(createNeonCandidateDiagnosticSessionRepository(pool).getSession(candidateId, sessionId))
      .rejects.toThrow("Diagnostic introuvable.");
    expect(query.mock.calls[0][0]).toContain("candidate_id = $2::uuid");
    expect(query.mock.calls[0][1]).toEqual([sessionId, candidateId]);
  });
});
