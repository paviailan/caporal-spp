import type { CandidateProgramRepository, CandidateProgramTransaction, CandidateProgramRecord, CandidateProgramSessionState } from "../planning/candidate-program-service";
import type { CandidatePreparation } from "../planning/candidate-account";
import type { CandidateDiagnosticRecord } from "../planning/candidate-diagnostic-service";
import type { CandidateDiagnosticResponse } from "../planning/candidate-diagnostic";
import type { InitialProgram } from "../planning/program";
import type { DiagnosticResult } from "../planning/diagnostic-session";
import { readCandidateProgress, type NeonCandidateClient, type NeonCandidatePool } from "./neon-candidate-practice-repository";

type Row = Record<string, unknown>;
function requiredString(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== "string" || !value) throw new Error("PostgreSQL returned invalid " + key);
  return value;
}
function requiredNumber(row: Row, key: string): number {
  const value = Number(row[key]);
  if (!Number.isSafeInteger(value)) throw new Error("PostgreSQL returned invalid " + key);
  return value;
}
function timestamp(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value));
  if (!Number.isFinite(date.getTime())) throw new Error("PostgreSQL returned an invalid timestamp");
  return date.toISOString();
}
function dateOnly(value: unknown): string {
  if (typeof value === "string") return value.slice(0, 10);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  throw new Error("PostgreSQL returned invalid date");
}
function mapPreparation(row: Row): CandidatePreparation {
  const track = requiredString(row, "track");
  if (track !== "external-classic" && track !== "external-spv") throw new Error("PostgreSQL returned invalid preparation track");
  const parsed = typeof row.weekly_availability === "string" ? JSON.parse(row.weekly_availability) as unknown : row.weekly_availability;
  if (!Array.isArray(parsed)) throw new Error("PostgreSQL returned invalid availability");
  const weeklyAvailability = parsed.map(slot => {
    if (!slot || typeof slot !== "object") throw new Error("PostgreSQL returned invalid availability");
    const value = slot as Record<string, unknown>;
    if (!Number.isInteger(value.weekday) || !Number.isInteger(value.minutes)) throw new Error("PostgreSQL returned invalid availability");
    return { weekday: value.weekday as number, minutes: value.minutes as number };
  });
  const status = requiredString(row, "status");
  if (status !== "active" && status !== "paused" && status !== "archived") throw new Error("PostgreSQL returned invalid preparation status");
  return {
    id: requiredString(row, "id"),
    candidateId: requiredString(row, "candidate_id"),
    track,
    status,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
    version: requiredNumber(row, "version"),
    ...(row.target_exam_date ? { targetExamDate: dateOnly(row.target_exam_date) } : {}),
    weeklyAvailability,
    weeklyTargetMinutes: requiredNumber(row, "weekly_target_minutes"),
    physicalPreparationEnabled: row.physical_preparation_enabled === true
  };
}
function mapDiagnostic(row: Row): CandidateDiagnosticRecord {
  const status = requiredString(row, "status");
  const track = requiredString(row, "track");
  if (status !== "in-progress" && status !== "completed") throw new Error("PostgreSQL returned invalid diagnostic status");
  if (track !== "external-classic" && track !== "external-spv") throw new Error("PostgreSQL returned invalid diagnostic track");
  return {
    id: requiredString(row, "id"), candidateId: requiredString(row, "candidate_id"),
    preparationId: requiredString(row, "preparation_id"), track, catalogVersion: requiredString(row, "catalog_version"),
    status, createdAt: timestamp(row.created_at), updatedAt: timestamp(row.updated_at),
    ...(row.completed_at ? { completedAt: timestamp(row.completed_at) } : {})
  };
}
function mapSessionState(row: Row): CandidateProgramSessionState {
  const status = requiredString(row, "status");
  if (!["pending", "completed", "missed", "skipped"].includes(status)) throw new Error("PostgreSQL returned invalid programme session status");
  return {
    programId: requiredString(row, "program_id"),
    sessionId: requiredString(row, "session_id"),
    status: status as CandidateProgramSessionState["status"],
    originalDate: dateOnly(row.original_date),
    scheduledDate: dateOnly(row.scheduled_date),
    title: requiredString(row, "title"),
    sessionType: requiredString(row, "session_type"),
    durationMinutes: requiredNumber(row, "duration_minutes"),
    ...(row.actual_duration_minutes !== null && row.actual_duration_minutes !== undefined
      ? { actualDurationMinutes: requiredNumber(row, "actual_duration_minutes") } : {}),
    ...(row.completed_at ? { completedAt: timestamp(row.completed_at) } : {}),
    updatedAt: timestamp(row.updated_at)
  };
}
function mapProgram(row: Row): CandidateProgramRecord {
  const status = requiredString(row, "status");
  const track = requiredString(row, "track");
  if (!["proposed", "approved", "rejected", "archived"].includes(status)) throw new Error("PostgreSQL returned invalid programme status");
  if (track !== "external-classic" && track !== "external-spv") throw new Error("PostgreSQL returned invalid programme track");
  const payload = typeof row.program_payload === "string" ? JSON.parse(row.program_payload) as unknown : row.program_payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error("PostgreSQL returned invalid programme payload");
  return {
    id: requiredString(row, "id"), candidateId: requiredString(row, "candidate_id"),
    preparationId: requiredString(row, "preparation_id"), diagnosticId: requiredString(row, "diagnostic_id"),
    track, planVersion: requiredNumber(row, "plan_version"), catalogVersion: requiredString(row, "catalog_version"),
    startDate: dateOnly(row.start_date), targetExamDate: dateOnly(row.target_exam_date),
    status: status as CandidateProgramRecord["status"], program: payload as InitialProgram,
    createdAt: timestamp(row.created_at), updatedAt: timestamp(row.updated_at),
    ...(row.approved_at ? { approvedAt: timestamp(row.approved_at) } : {})
  };
}
const programColumns = "id, candidate_id, preparation_id, diagnostic_id, track, plan_version, catalog_version, start_date, target_exam_date, status, program_payload, created_at, updated_at, approved_at";

async function withTransaction<T>(pool: NeonCandidatePool, candidateId: string, operation: (transaction: CandidateProgramTransaction) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let active = false;
  try {
    await client.query("begin"); active = true;
    const owner = await client.query('select id from auth."user" where id = $1::uuid for update', [candidateId]);
    if (!owner.rows[0]) throw new Error("Authenticated candidate account was not found");
    const transaction = createTransaction(client, candidateId);
    const result = await operation(transaction);
    await client.query("commit"); active = false;
    return result;
  } catch (error) {
    if (active) { try { await client.query("rollback"); } catch { /* preserve original failure */ } }
    throw error;
  } finally { client.release(); }
}

function createTransaction(client: NeonCandidateClient, candidateId: string): CandidateProgramTransaction {
  return {
    async getActivePreparation() {
      const result = await client.query(
        "select id, candidate_id, track, status, target_exam_date, weekly_availability, weekly_target_minutes, physical_preparation_enabled, version, created_at, updated_at from app_private.candidate_preparations where candidate_id = $1::uuid and status = 'active' order by created_at desc limit 1 for update",
        [candidateId]
      );
      return result.rows[0] ? mapPreparation(result.rows[0]) : null;
    },
    async getLatestCompletedDiagnostic(preparationId) {
      const result = await client.query(
        "select id, candidate_id, preparation_id, track, catalog_version, status, created_at, updated_at, completed_at from app_private.candidate_diagnostics where candidate_id = $1::uuid and preparation_id = $2::uuid and status = 'completed' order by completed_at desc limit 1",
        [candidateId, preparationId]
      );
      return result.rows[0] ? mapDiagnostic(result.rows[0]) : null;
    },
    async listDiagnosticResponses(diagnosticId) {
      const result = await client.query(
        "select chapter_id, self_assessment_level from app_private.candidate_diagnostic_responses where candidate_id = $1::uuid and diagnostic_id = $2::uuid order by chapter_id",
        [candidateId, diagnosticId]
      );
      return result.rows.map(row => {
        const level = requiredString(row, "self_assessment_level");
        if (!["not-started", "beginner", "developing", "comfortable"].includes(level)) throw new Error("PostgreSQL returned invalid diagnostic level");
        return { chapterId: requiredString(row, "chapter_id"), level: level as CandidateDiagnosticResponse["level"] };
      });
    },
    async getLatestCompletedObjectiveDiagnostic(preparationId, track, catalogVersion) {
      const result = await client.query(
        `select id, candidate_id, preparation_id, track_id, catalog_version, result_snapshot
           from app_private.candidate_diagnostic_sessions
          where candidate_id = $1::uuid and preparation_id = $2::uuid and track_id = $3
            and catalog_version = $4 and status = 'completed' and result_snapshot is not null
          order by completed_at desc, id desc limit 1`,
        [candidateId, preparationId, track, catalogVersion]
      );
      const row = result.rows[0];
      if (!row) return null;
      const snapshot = typeof row.result_snapshot === "string" ? JSON.parse(row.result_snapshot) : row.result_snapshot;
      return {
        id: requiredString(row, "id"), candidateId: requiredString(row, "candidate_id"),
        preparationId: requiredString(row, "preparation_id"), track: requiredString(row, "track_id") as CandidatePreparation["track"],
        catalogVersion: requiredString(row, "catalog_version"), result: snapshot as DiagnosticResult
      };
    },
    async getProposedProgram(preparationId) {
      const result = await client.query(
        `select ${programColumns} from app_private.candidate_programs where candidate_id = $1::uuid and preparation_id = $2::uuid and status = 'proposed' order by plan_version desc limit 1`,
        [candidateId, preparationId]
      );
      return result.rows[0] ? mapProgram(result.rows[0]) : null;
    },
    async getApprovedProgram(preparationId) {
      const result = await client.query(
        `select ${programColumns} from app_private.candidate_programs where candidate_id = $1::uuid and preparation_id = $2::uuid and status = 'approved' order by approved_at desc limit 1`,
        [candidateId, preparationId]
      );
      return result.rows[0] ? mapProgram(result.rows[0]) : null;
    },
    async listProgramHistory(preparationId) {
      const result = await client.query(
        `select ${programColumns} from app_private.candidate_programs where candidate_id = $1::uuid and preparation_id = $2::uuid order by plan_version desc`,
        [candidateId, preparationId]
      );
      return result.rows.map(mapProgram);
    },
    async getNextPlanVersion(preparationId) {
      const result = await client.query(
        "select coalesce(max(plan_version), 0) + 1 as next_version from app_private.candidate_programs where candidate_id = $1::uuid and preparation_id = $2::uuid",
        [candidateId, preparationId]
      );
      return requiredNumber(result.rows[0], "next_version");
    },
    async insertProgram(program) {
      await client.query(
        "insert into app_private.candidate_programs (id, candidate_id, preparation_id, diagnostic_id, track, plan_version, catalog_version, start_date, target_exam_date, status, program_payload, created_at, updated_at) values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6, $7, $8::date, $9::date, $10, $11::jsonb, $12::timestamptz, $13::timestamptz)",
        [program.id, candidateId, program.preparationId, program.diagnosticId, program.track, program.planVersion, program.catalogVersion, program.startDate, program.targetExamDate, program.status, JSON.stringify(program.program), program.createdAt, program.updatedAt]
      );
    },
    async getWeeklyProgress(preparation, today) {
      if (preparation.candidateId !== candidateId || preparation.status !== "active") throw new Error("Weekly adaptation preparation scope mismatch");
      return readCandidateProgress(client,candidateId,preparation.track,today,preparation.id);
    },
    async approveProgram(preparationId, programId, updatedAt, preservedStates) {
      await client.query(
        "update app_private.candidate_programs set status = 'archived', updated_at = $3::timestamptz where candidate_id = $1::uuid and preparation_id = $2::uuid and status = 'approved'",
        [candidateId, preparationId, updatedAt]
      );
      const result = await client.query(
        `update app_private.candidate_programs set status = 'approved', approved_at = $4::timestamptz, updated_at = $4::timestamptz where candidate_id = $1::uuid and preparation_id = $2::uuid and id = $3::uuid and status = 'proposed' returning ${programColumns}`,
        [candidateId, preparationId, programId, updatedAt]
      );
      if (!result.rows[0]) throw new Error("Stale programme proposal not found");
      const approved = mapProgram(result.rows[0]);
      const sessions = approved.program.weeks.flatMap(week => week.sessions).map(session => ({
        session_id: session.id,
        scheduled_date: session.date,
        title: session.title,
        session_type: session.type,
        duration_minutes: session.durationMinutes
      }));
      if (approved.program.weeklyAdaptation) {
        const revision = approved.program.weeklyAdaptation;
        if (!preservedStates || preservedStates.some(state=>state.programId!==revision.sourceProgramId)) throw new Error("Weekly adaptation missing source states");
        const byId = new Map(preservedStates.map(state=>[state.sessionId,state]));
        const additions = new Set(revision.additions.map(item=>item.sessionId));
        const removed = new Set(revision.additions.flatMap(item=>item.replaces?[item.replaces.sessionId]:[]));
        const retainedIds = new Set(sessions.map(session=>session.session_id));
        if (byId.size !== preservedStates.length || additions.size !== revision.additions.length ||
          retainedIds.size !== sessions.length || sessions.length !== byId.size + additions.size - removed.size ||
          revision.additions.some(item=>byId.has(item.sessionId) || !retainedIds.has(item.sessionId)) ||
          sessions.some(session=>!byId.has(session.session_id) && !additions.has(session.session_id)) ||
          preservedStates.some(state=>!retainedIds.has(state.sessionId) && !removed.has(state.sessionId)) ||
          revision.additions.some(item=>{
            if (!item.replaces) return false;
            const state=byId.get(item.replaces.sessionId);
            const replacement=sessions.find(session=>session.session_id===item.sessionId);
            return !state || !replacement || retainedIds.has(state.sessionId) || state.status!=="pending" ||
              state.sessionType!=="review" || state.scheduledDate<=revision.proposedOn ||
              state.actualDurationMinutes!==undefined || !!state.completedAt ||
              state.scheduledDate!==replacement.scheduled_date || state.durationMinutes!==replacement.duration_minutes;
          }) || removed.size!==revision.additions.filter(item=>item.replaces).length) throw new Error("Weekly adaptation state mismatch");
        const rows = sessions.map(session=>{
          const state=byId.get(session.session_id);
          return {...session,original_date:state?.originalDate ?? session.scheduled_date,
            status:state?.status ?? "pending",actual_duration_minutes:state?.actualDurationMinutes ?? null,
            completed_at:state?.completedAt ?? null,updated_at:state?.updatedAt ?? updatedAt};
        });
        const inserted = await client.query(
          `insert into app_private.candidate_program_session_states
            (program_id,candidate_id,session_id,original_date,scheduled_date,title,session_type,duration_minutes,status,actual_duration_minutes,completed_at,updated_at)
            select $1::uuid,$2::uuid,item.session_id,item.original_date,item.scheduled_date,item.title,item.session_type,
              item.duration_minutes,item.status,item.actual_duration_minutes,item.completed_at,item.updated_at
            from jsonb_to_recordset($3::jsonb) as item(session_id text,original_date date,scheduled_date date,title text,session_type text,
              duration_minutes integer,status text,actual_duration_minutes integer,completed_at timestamptz,updated_at timestamptz)`,
          [approved.id,candidateId,JSON.stringify(rows)]
        );
        if (inserted.rowCount!==sessions.length) throw new Error("Incomplete programme session snapshot");
      } else if (sessions.length > 0) {
        // Persist the immutable snapshots in a single database round trip.
        // Constraints and the approval guard still run for every inserted row;
        // any conflict rolls back the entire programme approval transaction.
        const inserted = await client.query(
          `insert into app_private.candidate_program_session_states
            (program_id, candidate_id, session_id, original_date, scheduled_date, title, session_type, duration_minutes, updated_at)
            select $1::uuid, $2::uuid, item.session_id, item.scheduled_date, item.scheduled_date,
                   item.title, item.session_type, item.duration_minutes, $4::timestamptz
            from jsonb_to_recordset($3::jsonb) as item(session_id text, scheduled_date date, title text, session_type text, duration_minutes integer)`,
          [approved.id, candidateId, JSON.stringify(sessions), updatedAt]
        );
        if (inserted.rowCount !== sessions.length) throw new Error("Incomplete programme session snapshot");
      }
      return approved;
    },
    async rejectProgram(preparationId, programId, updatedAt) {
      const result = await client.query(
        `update app_private.candidate_programs set status = 'rejected', updated_at = $4::timestamptz where candidate_id = $1::uuid and preparation_id = $2::uuid and id = $3::uuid and status = 'proposed' returning ${programColumns}`,
        [candidateId, preparationId, programId, updatedAt]
      );
      if (!result.rows[0]) throw new Error("Stale programme proposal not found");
      return mapProgram(result.rows[0]);
    },
    async listSessionStates(programId) {
      const result = await client.query(
        "select program_id, session_id, status, original_date, scheduled_date, title, session_type, duration_minutes, actual_duration_minutes, completed_at, updated_at from app_private.candidate_program_session_states where candidate_id = $1::uuid and program_id = $2::uuid order by scheduled_date, session_id",
        [candidateId, programId]
      );
      return result.rows.map(mapSessionState);
    },
    async updateSessionState(preparationId, programId, sessionId, status, actualDurationMinutes, updatedAt) {
      const result = await client.query(
        "update app_private.candidate_program_session_states set status = $5, actual_duration_minutes = case when $5 = 'completed' then coalesce($6, duration_minutes) else null end, completed_at = case when $5 = 'completed' then $7::timestamptz else null end, updated_at = $7::timestamptz, version = version + 1 where candidate_id = $1::uuid and program_id = $2::uuid and session_id = $3 and $4::uuid = (select id from app_private.candidate_preparations where id = $4::uuid and candidate_id = $1::uuid and status = 'active') and status in ('pending','missed') returning program_id, session_id, status, original_date, scheduled_date, title, session_type, duration_minutes, actual_duration_minutes, completed_at, updated_at",
        [candidateId, programId, sessionId, preparationId, status, actualDurationMinutes, updatedAt]
      );
      if (!result.rows[0]) throw new Error("Candidate programme session is immutable or not found");
      return mapSessionState(result.rows[0]);
    }
  };
}
export function createNeonCandidateProgramRepository(pool: NeonCandidatePool): CandidateProgramRepository {
  return { withCandidateTransaction<T>(candidateId: string, operation: (transaction: CandidateProgramTransaction) => Promise<T>) {
    return withTransaction(pool, candidateId, operation);
  }};
}
