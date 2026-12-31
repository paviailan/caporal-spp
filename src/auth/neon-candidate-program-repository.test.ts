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
function fixture(count = sessions.length, persistedSessions = sessions, revision?: {sourceProgramId:string; proposedOn?:string; additions: {sessionId:string;replaces?:{sessionId:string}}[]}) {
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
          program_payload: { weeks: [{ sessions: persistedSessions }], ...(revision ? {weeklyAdaptation:revision} : {}) }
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
  it("copies completed and missed states into an adjusted snapshot and initializes only the added session", async () => {
    const sourceProgramId = "40000000-0000-4000-8000-000000000004";
    const original = sessions.slice(0,2);
    const added = sessions[2];
    const db = fixture(3,[...original,added],{sourceProgramId,additions:[{sessionId:added.id}]});
    const states=original.map((s,i)=>({
      programId:sourceProgramId,sessionId:s.id,status:i===0?"completed" as const:"missed" as const,
      originalDate:s.date,scheduledDate:s.date,title:s.title,sessionType:s.type,durationMinutes:s.durationMinutes,
      ...(i===0?{actualDurationMinutes:25,completedAt:now}:{}),updatedAt:now
    }));
    await db.repository.withCandidateTransaction(candidateId,tx=>tx.approveProgram(preparationId,programmeId,now,states));
    const writes=db.calls.filter(c=>c.sql.includes("insert into app_private.candidate_program_session_states"));
    expect(writes).toHaveLength(1);
    expect(JSON.parse(writes[0].params?.[2] as string)).toMatchObject([
      {session_id:original[0].id,status:"completed",actual_duration_minutes:25,completed_at:now},
      {session_id:original[1].id,status:"missed",actual_duration_minutes:null,completed_at:null},
      {session_id:added.id,status:"pending",actual_duration_minutes:null,completed_at:null}
    ]);
    expect(db.calls.at(-1)?.sql).toBe("commit");
  });
  it.each(["pending","completed","missed","skipped"] as const)("only permits replacement of future pending review states: %s", async status=>{
    const sourceProgramId="source";
    const original=sessions[0], retained=sessions[1], replacement=sessions[2];
    const db=fixture(2,[retained,replacement],{sourceProgramId,proposedOn:"2026-12-31",additions:[{sessionId:replacement.id,replaces:{sessionId:original.id}}]});
    const states=[original,retained].map((s,i)=>({programId:sourceProgramId,sessionId:s.id,status:i===0?status:"completed" as const,
      originalDate:s.date,scheduledDate:s.date,title:s.title,sessionType:s.type,durationMinutes:s.durationMinutes,
      ...(i===1?{actualDurationMinutes:25,completedAt:now}:{}),updatedAt:now}));
    const approval=db.repository.withCandidateTransaction(candidateId,tx=>tx.approveProgram(preparationId,programmeId,now,states));
    if(status==="pending"){
      await approval;
      const write=db.calls.find(c=>c.sql.includes("insert into app_private.candidate_program_session_states"))!;
      expect(JSON.parse(write.params?.[2] as string)).toMatchObject([{session_id:retained.id,status:"completed",actual_duration_minutes:25},{session_id:replacement.id,status:"pending"}]);
      expect(db.calls.at(-1)?.sql).toBe("commit");
    } else {
      await expect(approval).rejects.toThrow("Weekly adaptation state mismatch");
      expect(db.calls.at(-1)?.sql).toBe("rollback");
    }
  });
  it("fails atomically when weekly state history is missing", async () => {
    const db=fixture(3,sessions.slice(0,3),{sourceProgramId:"source",additions:[{sessionId:sessions[2].id}]});
    await expect(db.repository.withCandidateTransaction(candidateId,tx=>tx.approveProgram(preparationId,programmeId,now,[]))).rejects.toThrow("Weekly adaptation");
    expect(db.calls.at(-1)?.sql).toBe("rollback");
    expect(db.calls.some(c=>c.sql.includes("insert into app_private.candidate_program_session_states"))).toBe(false);
  });
  it("bounds QCM evidence by candidate, track and preparation start", async () => {
    const db=fixture();
    const preparation={id:preparationId,candidateId,track:"external-classic" as const,status:"active" as const,createdAt:now,updatedAt:now,version:1,weeklyAvailability:[],weeklyTargetMinutes:120,physicalPreparationEnabled:false};
    await db.repository.withCandidateTransaction(candidateId,tx=>tx.getWeeklyProgress(preparation,"2026-12-31"));
    const read=db.calls.find(c=>c.sql.includes("practice_attempts"))!;
    expect(read.params).toEqual([candidateId,"external-classic",preparationId]);
    expect(read.sql).toContain("ps.started_at >= active.created_at");
    expect(read.sql).toContain("newer.id<>active.id");
    expect(read.sql).toContain("pa.candidate_id = $1::uuid");
    await expect(db.repository.withCandidateTransaction(candidateId,tx=>tx.getWeeklyProgress({...preparation,candidateId:"other"},"2026-12-31"))).rejects.toThrow("scope mismatch");
  });
  it("does not issue an insert for an empty programme", async () => {
    const db = fixture(0, []);
    await db.repository.withCandidateTransaction(candidateId, tx => tx.approveProgram(preparationId, programmeId, now));
    expect(db.calls.some(call => call.sql.includes("insert into app_private.candidate_program_session_states"))).toBe(false);
    expect(db.calls.at(-1)?.sql).toBe("commit");
  });
});
