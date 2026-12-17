import type { NeonCandidatePool, NeonCandidateClient } from "./neon-candidate-practice-repository";
import type { ExamTrack } from "../planning/types";
import type { DiagnosticResult } from "../planning/diagnostic-session";
import type { InitialProgram } from "../planning/program";

type Row = Record<string, unknown>;
export interface CompletedDiagnosticForProgram {
  id: string;
  track: ExamTrack;
  result: DiagnosticResult;
}
export interface CandidateProgramProposal {
  id: string;
  preparationId: string;
  diagnosticSessionId: string;
  track: ExamTrack;
  status: "pending_approval" | "approved" | "superseded";
  program: InitialProgram;
  createdAt: string;
  approvedAt?: string;
}
export class CandidateProgramProposalNotFoundError extends Error {}
export class CandidateProgramProposalConflictError extends Error {}
export interface CandidateProgramProposalRepository {
  getLatestCompletedDiagnostic(candidateId: string, track: ExamTrack): Promise<CompletedDiagnosticForProgram | null>;
  createProposal(input: { candidateId: string; preparationId: string; preparationVersion: number; diagnosticSessionId: string; track: ExamTrack; program: InitialProgram }): Promise<CandidateProgramProposal>;
  getLatestProposal(candidateId: string): Promise<CandidateProgramProposal | null>;
  approveProposal(candidateId: string, proposalId: string): Promise<CandidateProgramProposal>;
}
function iso(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value));
  if (!Number.isFinite(date.getTime())) throw new Error("PostgreSQL returned an invalid programme timestamp");
  return date.toISOString();
}
function parseTrack(value: unknown): ExamTrack {
  if (value !== "external-classic" && value !== "external-spv") throw new Error("PostgreSQL returned an invalid programme track");
  return value;
}
function parseProgram(value: unknown): InitialProgram {
  const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("PostgreSQL returned an invalid programme snapshot");
  return parsed as InitialProgram;
}
function mapProposal(row: Row): CandidateProgramProposal {
  const status = row.status;
  if (status !== "pending_approval" && status !== "approved" && status !== "superseded") {
    throw new Error("PostgreSQL returned an invalid programme proposal status");
  }
  return {
    id: String(row.id),
    preparationId: String(row.preparation_id),
    diagnosticSessionId: String(row.diagnostic_session_id),
    track: parseTrack(row.track_id),
    status,
    program: parseProgram(row.program_snapshot),
    createdAt: iso(row.created_at),
    ...(row.approved_at ? { approvedAt: iso(row.approved_at) } : {})
  };
}
async function withTransaction<T>(pool: NeonCandidatePool, run: (client: NeonCandidateClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let active = false;
  try {
    await client.query("begin");
    active = true;
    const value = await run(client);
    await client.query("commit");
    active = false;
    return value;
  } catch (error) {
    if (active) { try { await client.query("rollback"); } catch { /* preserve original error */ } }
    throw error;
  } finally { client.release(); }
}
export function createNeonCandidateProgramProposalRepository(pool: NeonCandidatePool): CandidateProgramProposalRepository {
  return {
    async getLatestCompletedDiagnostic(candidateId, track) {
      const client = await pool.connect();
      try {
        const result = await client.query(
          `select id, track_id, result_snapshot
             from app_private.candidate_diagnostic_sessions
            where candidate_id = $1::uuid and track_id = $2 and status = 'completed'
              and result_snapshot is not null
            order by completed_at desc, id desc limit 1`,
          [candidateId, track]
        );
        const row = result.rows[0];
        if (!row) return null;
        const parsed = typeof row.result_snapshot === "string" ? JSON.parse(row.result_snapshot) as unknown : row.result_snapshot;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("PostgreSQL returned an invalid diagnostic result");
        return { id: String(row.id), track: parseTrack(row.track_id), result: parsed as DiagnosticResult };
      } finally { client.release(); }
    },
    async createProposal(input) {
      return withTransaction(pool, async client => {
        const owner = await client.query(
          'select id from app_private.candidate_profiles where id = $1::uuid for update',
          [input.candidateId]
        );
        if (!owner.rows[0]) throw new CandidateProgramProposalNotFoundError("Profil candidat introuvable.");
        const preparation = await client.query(
          `select id from app_private.candidate_preparations
            where id = $1::uuid and candidate_id = $2::uuid and track = $3 and version = $4 and status = 'active'
            for share`,
          [input.preparationId, input.candidateId, input.track, input.preparationVersion]
        );
        if (!preparation.rows[0]) throw new CandidateProgramProposalConflictError("La préparation active a changé. Rechargez votre espace.");
        const diagnostic = await client.query(
          `select id from app_private.candidate_diagnostic_sessions
            where id = $1::uuid and candidate_id = $2::uuid and track_id = $3 and status = 'completed'
            for share`,
          [input.diagnosticSessionId, input.candidateId, input.track]
        );
        if (!diagnostic.rows[0]) throw new CandidateProgramProposalConflictError("Un diagnostic terminé est nécessaire pour générer le programme.");
        await client.query(
          `update app_private.candidate_program_proposals set status = 'superseded'
            where candidate_id = $1::uuid and status = 'pending_approval'`,
          [input.candidateId]
        );
        const inserted = await client.query(
          `insert into app_private.candidate_program_proposals
            (candidate_id, preparation_id, diagnostic_session_id, track_id, program_snapshot)
           values ($1::uuid, $2::uuid, $3::uuid, $4, $5::jsonb)
           returning id, preparation_id, diagnostic_session_id, track_id, status, program_snapshot, created_at, approved_at`,
          [input.candidateId, input.preparationId, input.diagnosticSessionId, input.track, JSON.stringify(input.program)]
        );
        return mapProposal(inserted.rows[0]);
      });
    },
    async getLatestProposal(candidateId) {
      const client = await pool.connect();
      try {
        const result = await client.query(
          `select id, preparation_id, diagnostic_session_id, track_id, status, program_snapshot, created_at, approved_at
             from app_private.candidate_program_proposals
            where candidate_id = $1::uuid order by created_at desc, id desc limit 1`,
          [candidateId]
        );
        return result.rows[0] ? mapProposal(result.rows[0]) : null;
      } finally { client.release(); }
    },
    async approveProposal(candidateId, proposalId) {
      return withTransaction(pool, async client => {
        await client.query('select id from app_private.candidate_profiles where id = $1::uuid for update', [candidateId]);
        const selected = await client.query(
          `select id, preparation_id from app_private.candidate_program_proposals
            where id = $1::uuid and candidate_id = $2::uuid and status = 'pending_approval'
            for update`,
          [proposalId, candidateId]
        );
        if (!selected.rows[0]) {
          const exists = await client.query(
            "select status from app_private.candidate_program_proposals where id = $1::uuid and candidate_id = $2::uuid",
            [proposalId, candidateId]
          );
          if (!exists.rows[0]) throw new CandidateProgramProposalNotFoundError("Proposition de programme introuvable.");
          throw new CandidateProgramProposalConflictError("Cette proposition n'est plus en attente de validation.");
        }
        const activePreparation = await client.query(
          `select id from app_private.candidate_preparations
            where id = $1::uuid and candidate_id = $2::uuid and status = 'active'`,
          [selected.rows[0].preparation_id, candidateId]
        );
        if (!activePreparation.rows[0]) {
          throw new CandidateProgramProposalConflictError("Cette préparation n'est plus active. Générez un nouveau programme depuis votre préparation actuelle.");
        }
        await client.query(
          `update app_private.candidate_program_proposals set status = 'superseded'
            where preparation_id = $1::uuid and candidate_id = $2::uuid and status = 'approved'`,
          [selected.rows[0].preparation_id, candidateId]
        );
        const updated = await client.query(
          `update app_private.candidate_program_proposals
              set status = 'approved', approved_at = now()
            where id = $1::uuid and candidate_id = $2::uuid and status = 'pending_approval'
            returning id, preparation_id, diagnostic_session_id, track_id, status, program_snapshot, created_at, approved_at`,
          [proposalId, candidateId]
        );
        return mapProposal(updated.rows[0]);
      });
    }
  };
}
