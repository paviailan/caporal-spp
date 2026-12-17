import type { Pool } from "pg";
import type { ExamTrack } from "../planning/types";
import {
  buildDiagnosticQuestionSet,
  scoreDiagnostic,
  type DiagnosticAnswer,
  type DiagnosticQuestionCandidate,
  type DiagnosticQuestionDelivery,
  type DiagnosticResult
} from "../planning/diagnostic-session";

type Row = Record<string, unknown>;
interface Client {
  query(text: string, values?: unknown[]): Promise<{ rows: Row[]; rowCount: number | null }>;
  release(): void;
}
export interface DiagnosticPool { connect(): Promise<Client> }
export type CandidateDiagnosticSessionStatus = "active" | "completed" | "abandoned";
export interface CandidateDiagnosticSession {
  id: string;
  track: ExamTrack;
  status: CandidateDiagnosticSessionStatus;
  questions: DiagnosticQuestionDelivery[];
  answers: DiagnosticAnswer[];
  result?: DiagnosticResult;
  startedAt: string;
  completedAt?: string;
}
export class CandidateDiagnosticNotFoundError extends Error {}
export class CandidateDiagnosticConflictError extends Error {}
export class CandidateDiagnosticValidationError extends Error {}
export interface CandidateDiagnosticSessionRepository {
  startSession(candidateId: string, track: ExamTrack, questions: DiagnosticQuestionCandidate[]): Promise<CandidateDiagnosticSession>;
  getActiveSession(candidateId: string): Promise<CandidateDiagnosticSession | null>;
  getSession(candidateId: string, sessionId: string): Promise<CandidateDiagnosticSession>;
  submitAnswer(input: { candidateId: string; sessionId: string; questionId: string; selectedOptionId: string }): Promise<{ answeredCount: number; totalQuestions: number }>;
  completeSession(candidateId: string, sessionId: string): Promise<DiagnosticResult>;
  abandonSession(candidateId: string, sessionId: string): Promise<void>;
}

function iso(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value));
  if (!Number.isFinite(date.getTime())) throw new Error("PostgreSQL returned an invalid diagnostic timestamp");
  return date.toISOString();
}
function parseTrack(value: unknown): ExamTrack {
  if (value !== "external-classic" && value !== "external-spv") {
    throw new Error("PostgreSQL returned an unsupported diagnostic track");
  }
  return value;
}
function parseStatus(value: unknown): CandidateDiagnosticSessionStatus {
  if (value !== "active" && value !== "completed" && value !== "abandoned") {
    throw new Error("PostgreSQL returned an unsupported diagnostic status");
  }
  return value;
}
function parseSnapshot(value: unknown): DiagnosticQuestionCandidate[] {
  const parsed = typeof value === "string" ? JSON.parse(value) : value;
  if (!Array.isArray(parsed)) throw new Error("PostgreSQL returned an invalid diagnostic question snapshot");
  return parsed as DiagnosticQuestionCandidate[];
}
function parseAnswers(rows: Row[]): DiagnosticAnswer[] {
  return rows.map(row => {
    if (typeof row.question_id !== "string" || typeof row.selected_option_id !== "string") {
      throw new Error("PostgreSQL returned an invalid diagnostic answer");
    }
    return { questionId: row.question_id, selectedOptionId: row.selected_option_id };
  });
}
function toDelivery(track: ExamTrack, snapshot: DiagnosticQuestionCandidate[]): DiagnosticQuestionDelivery[] {
  return buildDiagnosticQuestionSet(track, snapshot, snapshot.length);
}
async function transaction<T>(pool: DiagnosticPool, run: (client: Client) => Promise<T>): Promise<T> {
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
    if (active) {
      try { await client.query("rollback"); } catch { /* keep the original failure */ }
    }
    throw error;
  } finally {
    client.release();
  }
}
function mapSession(row: Row, answers: DiagnosticAnswer[]): CandidateDiagnosticSession {
  const track = parseTrack(row.track_id);
  const status = parseStatus(row.status);
  const snapshot = parseSnapshot(row.question_snapshot);
  const resultValue = row.result_snapshot;
  const result = resultValue == null ? undefined
    : (typeof resultValue === "string" ? JSON.parse(resultValue) : resultValue) as DiagnosticResult;
  return {
    id: String(row.id),
    track,
    status,
    questions: toDelivery(track, snapshot),
    answers,
    ...(result ? { result } : {}),
    startedAt: iso(row.started_at),
    ...(row.completed_at ? { completedAt: iso(row.completed_at) } : {})
  };
}

/**
 * Dedicated persistence for the initial diagnostic. The full answer key stays
 * in the server-only JSON snapshot; only the projected delivery leaves this repo.
 */
export function createNeonCandidateDiagnosticSessionRepository(pool: DiagnosticPool) {
  return {
    async startSession(candidateId: string, track: ExamTrack, questions: DiagnosticQuestionCandidate[]): Promise<CandidateDiagnosticSession> {
      if (!Array.isArray(questions) || questions.length < 1 || questions.length > 100) {
        throw new CandidateDiagnosticValidationError("Le diagnostic doit contenir entre 1 et 100 questions.");
      }
      // Validate metadata and track before any database write.
      if (questions.some(question => question.track !== track)) {
        throw new CandidateDiagnosticValidationError("Toutes les questions doivent appartenir à la voie active du candidat.");
      }
      buildDiagnosticQuestionSet(track, questions, questions.length);
      return transaction(pool, async client => {
        const preparation = await client.query(
          "select track from app_private.candidate_preparations where candidate_id = $1::uuid and status = 'active' for share",
          [candidateId]
        );
        if (preparation.rows[0]?.track !== track) {
          throw new CandidateDiagnosticConflictError("La voie du diagnostic ne correspond pas à votre préparation active.");
        }
        const inserted = await client.query(
          `insert into app_private.candidate_diagnostic_sessions
             (candidate_id, track_id, question_snapshot)
           values ($1::uuid, $2, $3::jsonb)
           returning id, track_id, status, question_snapshot, result_snapshot, started_at, completed_at`,
          [candidateId, track, JSON.stringify(questions)]
        );
        return mapSession(inserted.rows[0], []);
      });
    },

    async getActiveSession(candidateId: string): Promise<CandidateDiagnosticSession | null> {
      const client = await pool.connect();
      try {
        const session = await client.query(
          `select id, track_id, status, question_snapshot, result_snapshot, started_at, completed_at
             from app_private.candidate_diagnostic_sessions
            where candidate_id = $1::uuid and status = 'active'
            order by started_at desc, id desc
            limit 1`,
          [candidateId]
        );
        if (!session.rows[0]) return null;
        const answers = await client.query(
          `select question_id, selected_option_id
             from app_private.candidate_diagnostic_answers
            where session_id = $1::uuid and candidate_id = $2::uuid
            order by answered_at, id`,
          [session.rows[0].id, candidateId]
        );
        return mapSession(session.rows[0], parseAnswers(answers.rows));
      } finally {
        client.release();
      }
    },

    async getSession(candidateId: string, sessionId: string): Promise<CandidateDiagnosticSession> {
      const client = await pool.connect();
      try {
        const session = await client.query(
          `select id, track_id, status, question_snapshot, result_snapshot, started_at, completed_at
             from app_private.candidate_diagnostic_sessions
            where id = $1::uuid and candidate_id = $2::uuid`,
          [sessionId, candidateId]
        );
        if (!session.rows[0]) throw new CandidateDiagnosticNotFoundError("Diagnostic introuvable.");
        const answers = await client.query(
          `select question_id, selected_option_id
             from app_private.candidate_diagnostic_answers
            where session_id = $1::uuid and candidate_id = $2::uuid
            order by answered_at, id`,
          [sessionId, candidateId]
        );
        return mapSession(session.rows[0], parseAnswers(answers.rows));
      } finally {
        client.release();
      }
    },

    async submitAnswer(input: {
      candidateId: string; sessionId: string; questionId: string; selectedOptionId: string;
    }): Promise<{ answeredCount: number; totalQuestions: number }> {
      return transaction(pool, async client => {
        const sessionResult = await client.query(
          `select id, track_id, status, question_snapshot
             from app_private.candidate_diagnostic_sessions
            where id = $1::uuid and candidate_id = $2::uuid
            for update`,
          [input.sessionId, input.candidateId]
        );
        const session = sessionResult.rows[0];
        if (!session) throw new CandidateDiagnosticNotFoundError("Diagnostic introuvable.");
        if (session.status !== "active") throw new CandidateDiagnosticConflictError("Ce diagnostic n'est plus modifiable.");
        const snapshot = parseSnapshot(session.question_snapshot);
        const question = snapshot.find(item => item.id === input.questionId);
        if (!question) throw new CandidateDiagnosticValidationError("Cette question ne fait pas partie du diagnostic.");
        if (!question.options.some(option => option.id === input.selectedOptionId)) {
          throw new CandidateDiagnosticValidationError("La réponse choisie ne correspond pas à cette question.");
        }
        const existing = await client.query(
          `select selected_option_id from app_private.candidate_diagnostic_answers
            where session_id = $1::uuid and candidate_id = $2::uuid and question_id = $3::uuid`,
          [input.sessionId, input.candidateId, input.questionId]
        );
        if (existing.rows[0]) {
          if (existing.rows[0].selected_option_id !== input.selectedOptionId) {
            throw new CandidateDiagnosticConflictError("Une réponse a déjà été enregistrée pour cette question.");
          }
        } else {
          await client.query(
            `insert into app_private.candidate_diagnostic_answers
              (session_id, candidate_id, track_id, question_id, question_version, selected_option_id)
             values ($1::uuid, $2::uuid, $3, $4::uuid, $5, $6::uuid)`,
            [input.sessionId, input.candidateId, session.track_id, question.id, question.version, input.selectedOptionId]
          );
        }
        const count = await client.query(
          "select count(*)::int as answered_count from app_private.candidate_diagnostic_answers where session_id = $1::uuid and candidate_id = $2::uuid",
          [input.sessionId, input.candidateId]
        );
        return { answeredCount: Number(count.rows[0]?.answered_count ?? 0), totalQuestions: snapshot.length };
      });
    },

    async abandonSession(candidateId: string, sessionId: string): Promise<void> {
      return transaction(pool, async client => {
        const updated = await client.query(
          `update app_private.candidate_diagnostic_sessions
              set status = 'abandoned', completed_at = now()
            where id = $1::uuid and candidate_id = $2::uuid and status = 'active'
            returning id`,
          [sessionId, candidateId]
        );
        if (updated.rows[0]) return;
        const existing = await client.query(
          `select status from app_private.candidate_diagnostic_sessions
            where id = $1::uuid and candidate_id = $2::uuid
            for share`,
          [sessionId, candidateId]
        );
        if (!existing.rows[0]) throw new CandidateDiagnosticNotFoundError("Diagnostic introuvable.");
        if (existing.rows[0].status !== "abandoned") {
          throw new CandidateDiagnosticConflictError("Un diagnostic terminé ne peut pas être abandonné.");
        }
      });
    },

    async completeSession(candidateId: string, sessionId: string): Promise<DiagnosticResult> {
      return transaction(pool, async client => {
        const sessionResult = await client.query(
          `select id, track_id, status, question_snapshot, result_snapshot
             from app_private.candidate_diagnostic_sessions
            where id = $1::uuid and candidate_id = $2::uuid
            for update`,
          [sessionId, candidateId]
        );
        const session = sessionResult.rows[0];
        if (!session) throw new CandidateDiagnosticNotFoundError("Diagnostic introuvable.");
        if (session.status === "completed") {
          const value = session.result_snapshot;
          return (typeof value === "string" ? JSON.parse(value) : value) as DiagnosticResult;
        }
        if (session.status !== "active") throw new CandidateDiagnosticConflictError("Ce diagnostic a été abandonné.");
        const answersResult = await client.query(
          `select question_id, selected_option_id
             from app_private.candidate_diagnostic_answers
            where session_id = $1::uuid and candidate_id = $2::uuid`,
          [sessionId, candidateId]
        );
        const snapshot = parseSnapshot(session.question_snapshot);
        if (answersResult.rows.length !== snapshot.length) {
          throw new CandidateDiagnosticValidationError("Toutes les questions doivent recevoir une réponse avant la finalisation.");
        }
        const result = scoreDiagnostic(parseTrack(session.track_id), snapshot, parseAnswers(answersResult.rows));
        await client.query(
          `update app_private.candidate_diagnostic_sessions
              set status = 'completed', result_snapshot = $1::jsonb, completed_at = now()
            where id = $2::uuid and candidate_id = $3::uuid and status = 'active'`,
          [JSON.stringify(result), sessionId, candidateId]
        );
        return result;
      });
    }
  };
}
