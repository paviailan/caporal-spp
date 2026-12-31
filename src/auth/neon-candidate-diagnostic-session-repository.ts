import {candidateSources,type ContentSource} from "../planning/content-source";
import type { Pool } from "pg";
import { selectPublishedDiagnosticQuestions } from "../planning/diagnostic-published-selection";
import type { ExamTrack } from "../planning/types";
import { getTrackPedagogicalCatalog } from "../planning/catalog";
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
  preparationId?: string;
  catalogVersion?: string;
  status: CandidateDiagnosticSessionStatus;
  questions: DiagnosticQuestionDelivery[];
  answers: DiagnosticAnswer[];
  result?: DiagnosticResult;
  questionSources?:Record<string,ContentSource[]>;
  startedAt: string;
  completedAt?: string;
}
export class CandidateDiagnosticNotFoundError extends Error {}
export class CandidateDiagnosticConflictError extends Error {}
export class CandidateDiagnosticValidationError extends Error {}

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
    ...(row.preparation_id ? { preparationId: String(row.preparation_id) } : {}),
    ...(row.catalog_version ? { catalogVersion: String(row.catalog_version) } : {}),
    status,
    questions: toDelivery(track, snapshot),
    answers,
    ...(result ? { result } : {}),
    startedAt: iso(row.started_at),
    ...(row.completed_at ? { completedAt: iso(row.completed_at) } : {})
  };
}

async function completedSources(client:Client,session:CandidateDiagnosticSession):Promise<CandidateDiagnosticSession>{
 if(session.status!=="completed")return session;
 const rows=await client.query(`select s.question_id::text as question_id,s.version,jsonb_agg(jsonb_build_object('title',s.title,'issuer',s.issuer,'reference',s.reference,'url',s.url,'verifiedAt',s.verified_at::text,'type',s.source_type) order by s.id) as sources from app_private.question_sources s join unnest($1::uuid[],$2::integer[]) as requested(id,version) on requested.id=s.question_id and requested.version=s.version group by s.question_id,s.version`,[session.questions.map(q=>q.questionId),session.questions.map(q=>q.questionVersion)]);
 const byId=new Map(rows.rows.map(r=>[String(r.question_id)+':'+String(r.version),candidateSources(r.sources)]));
 return {...session,questionSources:Object.fromEntries(session.questions.map(q=>[q.questionId,byId.get(q.questionId+':'+q.questionVersion)??[]]))};
}
/**
 * Dedicated persistence for the initial diagnostic. The full answer key stays
 * in the server-only JSON snapshot; only the projected delivery leaves this repo.
 */
export function createNeonCandidateDiagnosticSessionRepository(pool: DiagnosticPool) {
  return {
    /** Select and freeze only current published versions, atomically with the start. */
    async startPublishedSession(candidateId: string): Promise<CandidateDiagnosticSession> {
      return transaction(pool, async client => {
        // Same lock order as the candidate account repository; serialize concurrent starts.
        const owner = await client.query('select id from auth."user" where id = $1::uuid for update', [candidateId]);
        if (!owner.rows[0]) throw new CandidateDiagnosticNotFoundError("Compte candidat introuvable.");
        const preparation = await client.query(
          "select id, track from app_private.candidate_preparations where candidate_id = $1::uuid and status = 'active' for share",
          [candidateId]
        );
        if (!preparation.rows[0]) throw new CandidateDiagnosticConflictError("Configure d'abord ta préparation.");
        const track = parseTrack(preparation.rows[0].track);
        const preparationId = String(preparation.rows[0].id);
        const catalogVersion = getTrackPedagogicalCatalog(track).version;
        const existing = await client.query(
          `select id, track_id, preparation_id, catalog_version, status, question_snapshot, result_snapshot, started_at, completed_at
            from app_private.candidate_diagnostic_sessions where candidate_id = $1::uuid and status = 'active' for update`,
          [candidateId]
        );
        if (existing.rows[0]) {
          if (existing.rows[0].track_id !== track || (existing.rows[0].preparation_id && existing.rows[0].preparation_id !== preparationId)) {
            throw new CandidateDiagnosticConflictError("Abandonne le diagnostic de ton ancienne préparation avant d'en commencer un autre.");
          }
          const answers = await client.query(
            "select question_id, selected_option_id from app_private.candidate_diagnostic_answers where session_id = $1::uuid and candidate_id = $2::uuid order by answered_at, id",
            [existing.rows[0].id, candidateId]
          );
          return mapSession(existing.rows[0], parseAnswers(answers.rows));
        }
        // At most two questions per objective, same snapshot of published versions and options.
        const bank = await client.query(
          `with ranked as (
             select q.id, q.track_id, q.chapter_id, q.learning_objective_id, qv.version,
                    qv.difficulty, qv.prompt, qv.explanation, qv.correct_option_id,
                    row_number() over (partition by q.learning_objective_id order by qv.difficulty, q.id) as rank
             from app_private.questions q
             join app_private.question_versions qv on qv.question_id = q.id and qv.version = q.current_version
             where q.track_id = $1 and q.status = 'published'
           )
           select r.*, (
             select jsonb_agg(jsonb_build_object('id', o.id, 'text', o.option_text) order by o.position)
             from app_private.question_options o where o.question_id = r.id and o.version = r.version
           ) as options
           from ranked r where r.rank <= 2`,
          [track]
        );
        const questions = selectPublishedDiagnosticQuestions(track, bank.rows.map(row => ({
          id: String(row.id), version: Number(row.version), track: parseTrack(row.track_id),
          chapterId: String(row.chapter_id), objectiveId: String(row.learning_objective_id),
          difficulty: Number(row.difficulty) as DiagnosticQuestionCandidate["difficulty"],
          prompt: String(row.prompt), explanation: String(row.explanation),
          correctOptionId: String(row.correct_option_id),
          options: (typeof row.options === "string" ? JSON.parse(row.options) : row.options) as DiagnosticQuestionCandidate["options"]
        })));
        if (!questions) throw new CandidateDiagnosticConflictError("La banque publiée ne couvre pas encore tous les chapitres et objectifs de ta voie.");
        const inserted = await client.query(
          `insert into app_private.candidate_diagnostic_sessions (candidate_id, track_id, question_snapshot, preparation_id, catalog_version)
           values ($1::uuid, $2, $3::jsonb, $4::uuid, $5)
           returning id, track_id, preparation_id, catalog_version, status, question_snapshot, result_snapshot, started_at, completed_at`,
          [candidateId, track, JSON.stringify(questions), preparationId, catalogVersion]
        );
        return mapSession(inserted.rows[0], []);
      });
    },

    async getLatestCompletedSession(candidateId: string): Promise<CandidateDiagnosticSession | null> {
      const client = await pool.connect();
      try {
        const session = await client.query(
          `select s.id, s.track_id, s.preparation_id, s.catalog_version, s.status, s.question_snapshot, s.result_snapshot, s.started_at, s.completed_at
            from app_private.candidate_diagnostic_sessions s
            join app_private.candidate_preparations p on p.candidate_id = s.candidate_id
              and p.track = s.track_id and p.status = 'active'
              and (s.preparation_id = p.id or s.preparation_id is null)
            where s.candidate_id = $1::uuid and s.status = 'completed'
            order by s.completed_at desc, s.id desc limit 1`, [candidateId]);
        if (!session.rows[0]) return null;
        const answers = await client.query(
          "select question_id, selected_option_id from app_private.candidate_diagnostic_answers where session_id = $1::uuid and candidate_id = $2::uuid order by answered_at, id",
          [session.rows[0].id, candidateId]
        );
        return await completedSources(client,mapSession(session.rows[0], parseAnswers(answers.rows)));
      } finally { client.release(); }
    },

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
          "select id, track from app_private.candidate_preparations where candidate_id = $1::uuid and status = 'active' for share",
          [candidateId]
        );
        if (preparation.rows[0]?.track !== track) {
          throw new CandidateDiagnosticConflictError("La voie du diagnostic ne correspond pas à votre préparation active.");
        }
        const inserted = await client.query(
          `insert into app_private.candidate_diagnostic_sessions
             (candidate_id, track_id, question_snapshot, preparation_id, catalog_version)
           values ($1::uuid, $2, $3::jsonb, $4::uuid, $5)
           returning id, track_id, preparation_id, catalog_version, status, question_snapshot, result_snapshot, started_at, completed_at`,
          [candidateId, track, JSON.stringify(questions), String(preparation.rows[0].id), getTrackPedagogicalCatalog(track).version]
        );
        return mapSession(inserted.rows[0], []);
      });
    },

    async getActiveSession(candidateId: string): Promise<CandidateDiagnosticSession | null> {
      const client = await pool.connect();
      try {
        const session = await client.query(
          `select id, track_id, preparation_id, catalog_version, status, question_snapshot, result_snapshot, started_at, completed_at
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
          `select id, track_id, preparation_id, catalog_version, status, question_snapshot, result_snapshot, started_at, completed_at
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
        return await completedSources(client,mapSession(session.rows[0], parseAnswers(answers.rows)));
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
        const result = scoreDiagnostic(parseTrack(session.track_id), parseSnapshot(session.question_snapshot), parseAnswers(answersResult.rows));
        if (result.answeredQuestions !== result.totalQuestions) throw new CandidateDiagnosticConflictError("Réponds à toutes les questions avant de terminer le diagnostic.");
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
