import {candidateSources,type ContentSource} from "../planning/content-source";
import type { LearningErrorCategory } from "../planning/assessment";
import type { QuestionReportCategory } from "../planning/question-reports";
import type { ExamTrack } from "../planning/types";
import { buildLearningProgress, type LearningProgress } from "../planning/learning-progress";
import type { PracticeAttempt } from "../planning/practice-session";
import { getTrackPedagogicalCatalog } from "../planning/catalog";

type Row = Record<string, unknown>;

export interface NeonCandidatePool {
  connect(): Promise<NeonCandidateClient>;
}
export interface NeonCandidateClient {
  query(text: string, values?: unknown[]): Promise<{ rows: Row[]; rowCount: number | null }>;
  release(): void;
}

export class CandidatePracticeNotFoundError extends Error {}
export class CandidatePracticeConflictError extends Error {}
export class CandidatePracticeValidationError extends Error {}

export interface CandidatePracticeSession {
  id: string;
  track: ExamTrack;
  status: "active" | "completed" | "abandoned";
  startedAt: string;
}
export interface CandidateIssuedQuestion {
  deliveryToken: string;
  question: {
    id: string;
    version: number;
    track: ExamTrack;
    domainId: string;
    chapterId: string;
    learningObjectiveId: string;
    prompt: string;
    options: { id: string; text: string }[];
    difficulty: 1 | 2 | 3 | 4;
    estimatedSeconds: number;
  };
  issuedAt: string;
}
export interface CandidatePracticeAnswer {
  attemptId: string;
  questionId: string;
  questionVersion: number;
  track: ExamTrack;
  chapterId: string;
  sessionId: string;
  selectedOptionId: string;
  correct: boolean;
  answeredAt: string;
  errorCategory?: LearningErrorCategory;
  correction: { correctOptionId: string; explanation: string; sources?: ContentSource[] };
}
export interface CandidateQuestionReport {
  id: string;
  questionId: string;
  questionVersion: number;
  category: QuestionReportCategory;
  description: string;
  promptSnapshot: string;
  suggestedAnswer?: string;
  status: "open" | "in-review" | "resolved";
  decision?: "confirmed-no-change" | "corrected" | "suspended" | "rejected" | "duplicate";
  submittedAt: string;
}

export interface CandidatePracticeSessionSummary extends CandidatePracticeSession {
  completedAt?: string;
  totalAttempts: number;
  correctAttempts: number;
  accuracyPercent: number;
  lastActivityAt?: string;
}

export interface CandidateQuestionFilters {
  domainId?: string;
  chapterId?: string;
  difficulty?: 1 | 2 | 3 | 4;
}

function requiredString(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== "string" || !value) throw new Error(`PostgreSQL returned invalid ${key}`);
  return value;
}
function requiredNumber(row: Row, key: string): number {
  const value = Number(row[key]);
  if (!Number.isInteger(value)) throw new Error(`PostgreSQL returned invalid ${key}`);
  return value;
}
function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") {
    const date = new Date(value);
    if (Number.isFinite(date.getTime())) return date.toISOString();
  }
  throw new Error("PostgreSQL returned an invalid timestamp");
}
function track(value: string): ExamTrack {
  if (value !== "external-classic" && value !== "external-spv") throw new Error("PostgreSQL returned an unsupported exam track");
  return value;
}
function categoryFromDb(value: string): QuestionReportCategory {
  const normalized = value.replaceAll("_", "-");
  const allowed: QuestionReportCategory[] = [
    "incorrect-answer","ambiguous-wording","multiple-valid-answers",
    "outdated-reference","incorrect-explanation","calculation-error","other"
  ];
  if (!allowed.includes(normalized as QuestionReportCategory)) throw new Error("PostgreSQL returned an unsupported report category");
  return normalized as QuestionReportCategory;
}
function statusFromDb(value: string): CandidateQuestionReport["status"] {
  const normalized = value.replaceAll("_", "-");
  if (normalized !== "open" && normalized !== "in-review" && normalized !== "resolved") {
    throw new Error("PostgreSQL returned an unsupported report status");
  }
  return normalized;
}
function toDb(value: string): string { return value.replaceAll("-", "_"); }
function mapSession(row: Row): CandidatePracticeSession {
  const status = requiredString(row, "status");
  if (status !== "active" && status !== "completed" && status !== "abandoned") {
    throw new Error("PostgreSQL returned an unsupported practice session status");
  }
  return {
    id: requiredString(row, "id"),
    track: track(requiredString(row, "track_id")),
    status,
    startedAt: iso(row.started_at)
  };
}
function mapIssued(row: Row, options: Row[]): CandidateIssuedQuestion {
  const difficulty = requiredNumber(row, "difficulty");
  if (difficulty < 1 || difficulty > 4) throw new Error("PostgreSQL returned invalid question difficulty");
  if (options.length !== 4) throw new Error("PostgreSQL returned an invalid candidate option count");
  const mappedOptions = options.map(option => ({
    id: requiredString(option, "id"),
    text: requiredString(option, "option_text")
  }));
  if (new Set(mappedOptions.map(option => option.id)).size !== 4) throw new Error("PostgreSQL returned duplicate candidate option IDs");
  return {
    deliveryToken: requiredString(row, "delivery_token"),
    question: {
      id: requiredString(row, "question_id"),
      version: requiredNumber(row, "question_version"),
      track: track(requiredString(row, "track_id")),
      domainId: requiredString(row, "domain_id"),
      chapterId: requiredString(row, "chapter_id"),
      learningObjectiveId: requiredString(row, "learning_objective_id"),
      prompt: requiredString(row, "prompt"),
      options: mappedOptions,
      difficulty: difficulty as 1 | 2 | 3 | 4,
      estimatedSeconds: requiredNumber(row, "estimated_seconds")
    },
    issuedAt: iso(row.issued_at)
  };
}
function mapAnswer(row: Row): CandidatePracticeAnswer {
  const errorCategory = row.error_category;
  const allowed: LearningErrorCategory[] = ["knowledge-gap","confusion","calculation","misreading","reasoning","rushed"];
  if (errorCategory !== null && errorCategory !== undefined
    && (typeof errorCategory !== "string" || !allowed.includes(errorCategory as LearningErrorCategory))) {
    throw new Error("PostgreSQL returned an unsupported learning error category");
  }
  return {
    attemptId: requiredString(row, "attempt_id"),
    questionId: requiredString(row, "question_id"),
    questionVersion: requiredNumber(row, "question_version"),
    track: track(requiredString(row, "track_id")),
    chapterId: requiredString(row, "chapter_id"),
    sessionId: requiredString(row, "session_id"),
    selectedOptionId: requiredString(row, "selected_option_id"),
    correct: row.is_correct === true,
    answeredAt: iso(row.answered_at),
    ...(typeof errorCategory === "string" ? { errorCategory: errorCategory as LearningErrorCategory } : {}),
    correction: {
      correctOptionId: requiredString(row, "correct_option_id"),
      explanation: requiredString(row, "explanation"),
      ...(row.sources==null?{}:{sources:candidateSources(row.sources)})
    }
  };
}
function mapReport(row: Row): CandidateQuestionReport {
  const suggested = row.suggested_answer;
  if (suggested !== null && suggested !== undefined && typeof suggested !== "string") {
    throw new Error("PostgreSQL returned an invalid suggested answer");
  }
  return {
    id: requiredString(row, "id"),
    questionId: requiredString(row, "question_id"),
    questionVersion: requiredNumber(row, "question_version"),
    category: categoryFromDb(requiredString(row, "category")),
    description: requiredString(row, "description"),
    promptSnapshot: requiredString(row, "prompt_snapshot"),
    ...(typeof suggested === "string" ? { suggestedAnswer: suggested } : {}),
    status: statusFromDb(requiredString(row, "status")),
    ...(typeof row.decision === "string" ? { decision: row.decision.replaceAll("_", "-") as CandidateQuestionReport["decision"] } : {}),
    submittedAt: iso(row.created_at)
  };
}

export interface CandidatePracticeRepository {
  startSession(candidateId: string, examTrack: ExamTrack): Promise<CandidatePracticeSession>;
  issueNextQuestion(candidateId: string, sessionId: string, filters?: CandidateQuestionFilters): Promise<CandidateIssuedQuestion | null>;
  submitAnswer(input: {
    candidateId: string; sessionId: string; deliveryToken: string;
    selectedOptionId: string; idempotencyKey: string; errorCategory?: LearningErrorCategory;
  }): Promise<CandidatePracticeAnswer>;
  submitReport(input: {
    candidateId: string; sessionId: string; deliveryToken: string;
    category: QuestionReportCategory; description: string; suggestedAnswer?: string;
  }): Promise<CandidateQuestionReport>;
  listOwnReports(candidateId: string): Promise<CandidateQuestionReport[]>;
  listSessions(candidateId: string, examTrack?: ExamTrack): Promise<CandidatePracticeSessionSummary[]>;
  closeSession(candidateId: string, sessionId: string, status: "completed" | "abandoned"): Promise<CandidatePracticeSession>;
  getProgress(candidateId: string, examTrack: ExamTrack, today: string): Promise<LearningProgress>;
}

async function withTransaction<T>(pool: NeonCandidatePool, operation: (client: NeonCandidateClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let active = false;
  try {
    await client.query("begin");
    active = true;
    const value = await operation(client);
    await client.query("commit");
    active = false;
    return value;
  } catch (error) {
    if (active) {
      try { await client.query("rollback"); } catch { /* preserve original failure */ }
    }
    throw error;
  } finally {
    client.release();
  }
}

export function createNeonCandidatePracticeRepository(pool: NeonCandidatePool): CandidatePracticeRepository {
  return {
    async startSession(candidateId: string, examTrack: ExamTrack): Promise<CandidatePracticeSession> {
      return withTransaction(pool, async client => {
        const preparation = await client.query(
          "select track from app_private.candidate_preparations where candidate_id = $1::uuid and status = 'active' for share",
          [candidateId]
        );
        const activeTrack = preparation.rows[0]?.track;
        if (activeTrack !== "external-classic" && activeTrack !== "external-spv") {
          throw new CandidatePracticeConflictError("Candidate must complete an active preparation before starting QCM practice");
        }
        if (activeTrack !== examTrack) {
          throw new CandidatePracticeConflictError("Requested QCM track does not match the candidate active preparation");
        }
        const available = await client.query(
          "select id from app_private.exam_tracks where id = $1 and is_active = true for share",
          [examTrack]
        );
        if (!available.rows[0]) throw new CandidatePracticeNotFoundError("Exam track is unavailable");
        const inserted = await client.query(
          `insert into app_private.practice_sessions (candidate_id, track_id)
           values ($1::uuid, $2) returning id, track_id, status, started_at`,
          [candidateId, examTrack]
        );
        return mapSession(inserted.rows[0]);
      });
    },

    async issueNextQuestion(
      candidateId: string,
      sessionId: string,
      filters: CandidateQuestionFilters = {}
    ): Promise<CandidateIssuedQuestion | null> {
      return withTransaction(pool, async client => {
        const sessionResult = await client.query(
          `select id, track_id, status from app_private.practice_sessions
            where id = $1::uuid and candidate_id = $2::uuid for update`,
          [sessionId, candidateId]
        );
        const session = sessionResult.rows[0];
        if (!session) throw new CandidatePracticeNotFoundError("Candidate practice session was not found");
        if (session.status !== "active") throw new CandidatePracticeConflictError("Candidate practice session is not active");

        await client.query(
          `update app_private.issued_questions iq
              set consumed_at = now()
             from app_private.questions q
            where iq.question_id = q.id
              and iq.session_id = $1::uuid and iq.candidate_id = $2::uuid
              and iq.consumed_at is null and q.status <> 'published'`,
          [sessionId, candidateId]
        );
        const pending = await client.query(
          `select iq.delivery_token, iq.issued_at, iq.question_id, iq.question_version,
                  q.track_id, q.domain_id, q.chapter_id, q.learning_objective_id,
                  qv.prompt, qv.difficulty, qv.estimated_seconds
             from app_private.issued_questions iq
             join app_private.questions q on q.id = iq.question_id
             join app_private.question_versions qv
               on qv.question_id = iq.question_id and qv.version = iq.question_version
            where iq.session_id = $1::uuid and iq.candidate_id = $2::uuid
              and iq.consumed_at is null and q.status = 'published'
            order by iq.issued_at desc
            limit 1
            for update of iq`,
          [sessionId, candidateId]
        );
        if (pending.rows[0]) {
          const pendingQuestion = pending.rows[0];
          const options = await client.query(
            `select id, option_text from app_private.question_options
              where question_id = $1::uuid and version = $2 order by position`,
            [pendingQuestion.question_id, pendingQuestion.question_version]
          );
          return mapIssued({
            ...pendingQuestion,
            delivery_token: pendingQuestion.delivery_token
          }, options.rows);
        }

        const selected = await client.query(
          `select q.id as question_id, q.track_id, q.domain_id, q.chapter_id,
                  q.learning_objective_id, qv.version as question_version, qv.prompt,
                  qv.difficulty, qv.estimated_seconds
             from app_private.questions q
             join app_private.question_versions qv
               on qv.question_id = q.id and qv.version = q.current_version
             join app_private.exam_tracks et on et.id = q.track_id and et.is_active = true
            where q.track_id = $1 and q.status = 'published'
              and ($2::text is null or q.domain_id = $2)
              and ($3::text is null or q.chapter_id = $3)
              and ($4::smallint is null or qv.difficulty = $4)
              and not exists (
                select 1 from app_private.issued_questions prior
                 where prior.session_id = $5::uuid and prior.question_id = q.id
              )
            order by q.created_at, q.id
            limit 1
            for share of q`,
          [session.track_id, filters.domainId ?? null, filters.chapterId ?? null, filters.difficulty ?? null, sessionId]
        );
        if (!selected.rows[0]) return null;
        const question = selected.rows[0];
        const issued = await client.query(
          `insert into app_private.issued_questions
            (session_id, candidate_id, track_id, question_id, question_version)
           values ($1::uuid, $2::uuid, $3, $4::uuid, $5)
           returning id, delivery_token, issued_at`,
          [sessionId, candidateId, session.track_id, question.question_id, question.question_version]
        );
        const options = await client.query(
          `select id, option_text from app_private.question_options
            where question_id = $1::uuid and version = $2 order by position`,
          [question.question_id, question.question_version]
        );
        return mapIssued({
          ...question,
          delivery_token: issued.rows[0].delivery_token,
          issued_at: issued.rows[0].issued_at
        }, options.rows);
      });
    },

    async submitAnswer(input: {
      candidateId: string; sessionId: string; deliveryToken: string;
      selectedOptionId: string; idempotencyKey: string; errorCategory?: LearningErrorCategory;
    }): Promise<CandidatePracticeAnswer> {
      return withTransaction(pool, async client => {
        await client.query(
          "select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended($1::text || ':' || $2::text, 0))",
          [input.candidateId, input.idempotencyKey]
        );
        const prior = await client.query(
          `select pa.id as attempt_id, pa.question_id, pa.question_version, q.track_id,
                  q.chapter_id, pa.session_id, pa.selected_option_id, pa.is_correct,
                  pa.answered_at, pa.error_category, qv.correct_option_id, qv.explanation,
                  (select coalesce(jsonb_agg(jsonb_build_object('title',s.title,'issuer',s.issuer,'reference',s.reference,'url',s.url,'verifiedAt',s.verified_at::text,'type',s.source_type) order by s.id),'[]'::jsonb) from app_private.question_sources s where s.question_id=qv.question_id and s.version=qv.version) as sources,
                  iq.delivery_token
             from app_private.practice_attempts pa
             join app_private.issued_questions iq on iq.id = pa.issued_question_id
             join app_private.questions q on q.id = pa.question_id
             join app_private.question_versions qv
               on qv.question_id = pa.question_id and qv.version = pa.question_version
            where pa.candidate_id = $1::uuid and pa.idempotency_key = $2::uuid
            for update of pa`,
          [input.candidateId, input.idempotencyKey]
        );
        if (prior.rows[0]) {
          const row = prior.rows[0];
          if (row.delivery_token !== input.deliveryToken || row.session_id !== input.sessionId
            || row.selected_option_id !== input.selectedOptionId
            || (row.error_category ?? null) !== (input.errorCategory ?? null)) {
            throw new CandidatePracticeConflictError("Idempotency key was already used with a different answer");
          }
          return mapAnswer(row);
        }

        const sessionResult = await client.query(
          `select id, status from app_private.practice_sessions
            where id = $1::uuid and candidate_id = $2::uuid for update`,
          [input.sessionId, input.candidateId]
        );
        if (!sessionResult.rows[0]) throw new CandidatePracticeNotFoundError("Candidate practice session was not found");
        if (sessionResult.rows[0].status !== "active") throw new CandidatePracticeConflictError("Candidate practice session is not active");

        const deliveryResult = await client.query(
          `select iq.id, iq.question_id, iq.question_version, iq.consumed_at,
                  q.track_id, q.chapter_id, q.status as question_status
             from app_private.issued_questions iq
             join app_private.questions q on q.id = iq.question_id
            where iq.delivery_token = $1::uuid
              and iq.session_id = $2::uuid and iq.candidate_id = $3::uuid
            for update of iq`,
          [input.deliveryToken, input.sessionId, input.candidateId]
        );
        const delivery = deliveryResult.rows[0];
        if (!delivery) throw new CandidatePracticeNotFoundError("Issued question does not belong to this candidate session");
        if (delivery.consumed_at) throw new CandidatePracticeConflictError("Question delivery has already been consumed");
        if (delivery.question_status !== "published") {
          throw new CandidatePracticeConflictError("Question is no longer published and cannot be answered");
        }

        const versionResult = await client.query(
          `select correct_option_id, explanation,
            (select coalesce(jsonb_agg(jsonb_build_object('title',s.title,'issuer',s.issuer,'reference',s.reference,'url',s.url,'verifiedAt',s.verified_at::text,'type',s.source_type) order by s.id),'[]'::jsonb) from app_private.question_sources s where s.question_id=qv.question_id and s.version=qv.version) as sources
            from app_private.question_versions qv where question_id = $1::uuid and version = $2`,
          [delivery.question_id, delivery.question_version]
        );
        const version = versionResult.rows[0];
        if (!version) throw new CandidatePracticeNotFoundError("Issued question version was not found");
        const optionResult = await client.query(
          `select id from app_private.question_options
            where id = $1::uuid and question_id = $2::uuid and version = $3`,
          [input.selectedOptionId, delivery.question_id, delivery.question_version]
        );
        if (!optionResult.rows[0]) throw new CandidatePracticeValidationError("Selected option does not belong to the issued question");
        const correct = version.correct_option_id === input.selectedOptionId;
        if (correct && input.errorCategory) {
          throw new CandidatePracticeValidationError("An error category cannot be attached to a correct answer");
        }

        const inserted = await client.query(
          `insert into app_private.practice_attempts
            (issued_question_id, session_id, candidate_id, question_id, question_version,
             selected_option_id, is_correct, idempotency_key, error_category)
           values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, $6::uuid, $7, $8::uuid, $9)
           returning id as attempt_id, question_id, question_version, session_id, selected_option_id,
                     is_correct, answered_at, error_category`,
          [delivery.id, input.sessionId, input.candidateId, delivery.question_id,
           delivery.question_version, input.selectedOptionId, correct, input.idempotencyKey,
           input.errorCategory ?? null]
        );
        await client.query(
          "update app_private.issued_questions set consumed_at = now() where id = $1::uuid and consumed_at is null",
          [delivery.id]
        );
        return mapAnswer({
          ...inserted.rows[0],
          track_id: delivery.track_id,
          chapter_id: delivery.chapter_id,
          correct_option_id: version.correct_option_id,
          explanation: version.explanation, sources: version.sources
        });
      });
    },

    async listSessions(candidateId: string, examTrack?: ExamTrack): Promise<CandidatePracticeSessionSummary[]> {
      const result = await pool.connect();
      try {
        const rows = await result.query(
          `select ps.id, ps.track_id, ps.status, ps.started_at, ps.completed_at,
                  count(pa.id)::int as total_attempts,
                  count(pa.id) filter (where pa.is_correct)::int as correct_attempts,
                  max(pa.answered_at) as last_activity_at
             from app_private.practice_sessions ps
             left join app_private.practice_attempts pa
               on pa.session_id = ps.id and pa.candidate_id = ps.candidate_id
            where ps.candidate_id = $1::uuid
              and ($2::text is null or ps.track_id = $2)
            group by ps.id
            order by ps.started_at desc
            limit 50`,
          [candidateId, examTrack ?? null]
        );
        return rows.rows.map(row => {
          const session = mapSession(row);
          const totalAttempts = requiredNumber(row, "total_attempts");
          const correctAttempts = requiredNumber(row, "correct_attempts");
          return {
            ...session,
            ...(row.completed_at ? { completedAt: iso(row.completed_at) } : {}),
            totalAttempts,
            correctAttempts,
            accuracyPercent: totalAttempts ? Math.round(correctAttempts / totalAttempts * 100) : 0,
            ...(row.last_activity_at ? { lastActivityAt: iso(row.last_activity_at) } : {})
          };
        });
      } finally {
        result.release();
      }
    },

    async closeSession(
      candidateId: string,
      sessionId: string,
      status: "completed" | "abandoned"
    ): Promise<CandidatePracticeSession> {
      return withTransaction(pool, async client => {
        const updated = await client.query(
          `update app_private.practice_sessions
              set status = $1, completed_at = now()
            where id = $2::uuid and candidate_id = $3::uuid and status = 'active'
            returning id, track_id, status, started_at`,
          [status, sessionId, candidateId]
        );
        if (updated.rows[0]) return mapSession(updated.rows[0]);
        const existing = await client.query(
          `select id, track_id, status, started_at from app_private.practice_sessions
            where id = $1::uuid and candidate_id = $2::uuid for share`,
          [sessionId, candidateId]
        );
        if (!existing.rows[0]) throw new CandidatePracticeNotFoundError("Candidate practice session was not found");
        if (existing.rows[0].status === status) return mapSession(existing.rows[0]);
        throw new CandidatePracticeConflictError("Candidate practice session is already closed");
      });
    },

    async getProgress(candidateId: string, examTrack: ExamTrack, today: string): Promise<LearningProgress> {
      const client = await pool.connect();
      try { return await readCandidateProgress(client, candidateId, examTrack, today); }
      finally { client.release(); }
    },

    async submitReport(input: {
      candidateId: string; sessionId: string; deliveryToken: string;
      category: QuestionReportCategory; description: string; suggestedAnswer?: string;
    }): Promise<CandidateQuestionReport> {
      return withTransaction(pool, async client => {
        const sessionResult = await client.query(
          `select id from app_private.practice_sessions
            where id = $1::uuid and candidate_id = $2::uuid for share`,
          [input.sessionId, input.candidateId]
        );
        if (!sessionResult.rows[0]) throw new CandidatePracticeNotFoundError("Candidate practice session was not found");
        const deliveryResult = await client.query(
          `select iq.id, iq.question_id, iq.question_version, q.status as question_status,
                  qv.prompt
             from app_private.issued_questions iq
             join app_private.questions q on q.id = iq.question_id
             join app_private.question_versions qv
               on qv.question_id = iq.question_id and qv.version = iq.question_version
            where iq.delivery_token = $1::uuid
              and iq.session_id = $2::uuid and iq.candidate_id = $3::uuid
            for update of iq`,
          [input.deliveryToken, input.sessionId, input.candidateId]
        );
        const delivery = deliveryResult.rows[0];
        if (!delivery) throw new CandidatePracticeNotFoundError("Issued question does not belong to this candidate session");
        if (!["published", "update_needed", "suspended"].includes(String(delivery.question_status))) {
          throw new CandidatePracticeConflictError("Issued question is not eligible for candidate reporting");
        }
        const existing = await client.query(
          `select id from app_private.question_reports
            where issued_question_id = $1::uuid and reporter_id = $2::uuid`,
          [delivery.id, input.candidateId]
        );
        if (existing.rows[0]) throw new CandidatePracticeConflictError("A report already exists for this question delivery");
        const inserted = await client.query(
          `insert into app_private.question_reports
            (issued_question_id, reporter_id, question_id, question_version,
             prompt_snapshot, category, description, suggested_answer, status)
           values ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, 'open')
           returning id, question_id, question_version, prompt_snapshot, category, description,
                     suggested_answer, status, decision, created_at`,
          [delivery.id, input.candidateId, delivery.question_id, delivery.question_version,
           delivery.prompt, toDb(input.category), input.description, input.suggestedAnswer ?? null]
        );
        await client.query(
          `insert into app_private.question_report_events
            (report_id, actor_id, event_type, event_payload)
           values ($1::uuid, $2::uuid, 'created', $3::jsonb)`,
          [inserted.rows[0].id, input.candidateId, JSON.stringify({ category: toDb(input.category) })]
        );
        return mapReport(inserted.rows[0]);
      });
    },

    async listOwnReports(candidateId: string): Promise<CandidateQuestionReport[]> {
      const client = await pool.connect();
      try {
        const result = await client.query(
          `select id, question_id, question_version, prompt_snapshot, category,
                  description, suggested_answer, status, decision, created_at
             from app_private.question_reports
            where reporter_id = $1::uuid
            order by created_at desc, id desc
            limit 100`,
          [candidateId]
        );
        return result.rows.map(mapReport);
      } finally {
        client.release();
      }
    }
  };
}

/** Preparation-bounded evidence uses sessions started since that preparation began. */
export async function readCandidateProgress(client: NeonCandidateClient, candidateId: string, examTrack: ExamTrack, today: string, preparationId?: string): Promise<LearningProgress> {
  const result = await client.query(
    `select pa.id, pa.question_id, pa.question_version, q.track_id, q.chapter_id,
            q.learning_objective_id, qv.difficulty, pa.session_id, pa.selected_option_id, pa.is_correct,
            pa.answered_at, pa.error_category
       from app_private.practice_attempts pa
       join app_private.questions q on q.id = pa.question_id
       join app_private.question_versions qv
         on qv.question_id = pa.question_id and qv.version = pa.question_version
       join app_private.practice_sessions ps
         on ps.id = pa.session_id and ps.candidate_id = pa.candidate_id
      where pa.candidate_id = $1::uuid and q.track_id = $2
        and ($3::uuid is null or exists (
          select 1 from app_private.candidate_preparations active
           where active.id=$3::uuid and active.candidate_id=$1::uuid and active.track=$2
             and active.status='active' and ps.started_at >= active.created_at
             and not exists (select 1 from app_private.candidate_preparations newer
               where newer.candidate_id=$1::uuid and newer.id<>active.id
                 and newer.created_at>active.created_at and newer.created_at<=ps.started_at)
        ))
      order by pa.answered_at, pa.id`,
    [candidateId, examTrack, preparationId ?? null]
  );
  const attempts: PracticeAttempt[] = result.rows.map(row => {
    const errorCategory = row.error_category;
    const allowed: LearningErrorCategory[] = ["knowledge-gap","confusion","calculation","misreading","reasoning","rushed"];
    if (errorCategory !== null && errorCategory !== undefined
      && (typeof errorCategory !== "string" || !allowed.includes(errorCategory as LearningErrorCategory))) {
      throw new Error("PostgreSQL returned an unsupported learning error category");
    }
    return {
      id: requiredString(row, "id"),
      questionId: requiredString(row, "question_id"),
      questionVersion: requiredNumber(row, "question_version"),
      track: track(requiredString(row, "track_id")),
      chapterId: requiredString(row, "chapter_id"),
      learningObjectiveId: requiredString(row, "learning_objective_id"),
      difficulty: requiredNumber(row, "difficulty") as 1 | 2 | 3 | 4,
      sessionId: requiredString(row, "session_id"),
      selectedOptionId: requiredString(row, "selected_option_id"),
      correct: row.is_correct === true,
      answeredAt: iso(row.answered_at),
      ...(typeof errorCategory === "string" ? { errorCategory: errorCategory as LearningErrorCategory } : {})
    };
  });
  const catalog = getTrackPedagogicalCatalog(examTrack);
  const chapters = catalog.domains.flatMap(domain =>
    domain.chapters.map(chapter => ({ chapterId: chapter.id, importance: chapter.importance }))
  );
  const objectives = catalog.domains.flatMap(domain =>
    domain.chapters.flatMap(chapter => chapter.learningObjectives.map((title, index) => ({
      objectiveId: chapter.learningObjectiveIds[index],
      chapterId: chapter.id,
      title
    })))
  );
  return buildLearningProgress(examTrack, attempts, chapters, today, objectives);
}
