import {candidateSources} from "../planning/content-source";
import { randomUUID } from "node:crypto";
import type { NeonCandidateClient, NeonCandidatePool } from "./neon-candidate-practice-repository";
import { createTimedPracticeSession, getMockExamProgress, recordMockExamAnswer, submitMockExam, type MockExamSession, type TimedPracticeSubject } from "../planning/mock-exam-session";
import { gradeMockExamSession, type PrivateMockExamQuestionVersion } from "../planning/mock-exam-grading";
import { buildTimedPracticeAvailability, timedPracticeView, TIMED_HISTORY_PAGE_SIZE, type TimedPracticeHistoryEntry, type TimedPracticeHistoryPage, type TimedPracticeHistoryDetail, type TimedPracticeResult, type TimedPracticeWorkspace } from "../planning/candidate-timed-practice";
import type { ExamTrack } from "../planning/types";

export class TimedPracticeError extends Error {
  constructor(public readonly status: 400 | 404 | 409, message: string) { super(message); }
}
export type TimedPracticeAction = { action: "start"; subject: TimedPracticeSubject }
  | { action: "answer"; sessionId: string; questionId: string; selectedOptionId: string }
  | { action: "submit"; sessionId: string };
type Row = Record<string, unknown>;
function parse<T>(value: unknown): T { return (typeof value === "string" ? JSON.parse(value) : value) as T; }
async function serverNow(client: NeonCandidateClient): Promise<string> {
  const { rows } = await client.query("select clock_timestamp() as server_time");
  return new Date(rows[0].server_time as string | Date).toISOString();
}
function parseTrack(value: unknown): ExamTrack {
  if (value !== "external-classic" && value !== "external-spv") throw new Error("Invalid preparation track");
  return value;
}
function fromBank(row: Row): PrivateMockExamQuestionVersion {
  return {
    id: String(row.id), version: Number(row.version), track: parseTrack(row.track_id),
    domainId: String(row.domain_id), chapterId: String(row.chapter_id), learningObjectiveId: String(row.learning_objective_id),
    prompt: String(row.prompt), explanation: String(row.explanation), correctOptionId: String(row.correct_option_id),
    estimatedSeconds: Number(row.estimated_seconds), difficulty: Number(row.difficulty) as 1|2|3|4,
    status: "published", options: parse(row.options), ...(row.sources==null?{}:{sources:candidateSources(row.sources)})
  };
}
async function finalize(client: NeonCandidateClient, session: MockExamSession, versions: PrivateMockExamQuestionVersion[], now: string) {
  const closed = submitMockExam(session, now);
  // A replaced or withdrawn version is not used to score this pedagogical practice.
  // Never correct with a new version, nor infer an official jury decision.
  const current = await client.query(
    "select id, current_version, status from app_private.questions where track_id = $1 and id = any($2::uuid[])",
    [session.track, versions.map(q=>q.id)]
  );
  const invalidatedQuestions = versions.filter(q => !current.rows.some(r => r.id === q.id && Number(r.current_version) === q.version && r.status === "published"))
    .map(q => ({ questionId: q.id, version: q.version, reason: "Cette version n'est plus publiée." }));
  const { learningAttempts: _notRecorded, ...result } = gradeMockExamSession({ session: closed, privateQuestionVersions: versions, invalidatedQuestions });
  return { session: closed, result };
}
async function persist(client: NeonCandidateClient, scope: unknown[], session: MockExamSession, result: TimedPracticeResult | null) {
  const changed = await client.query(
    `update app_private.candidate_timed_practice set session_snapshot = $4::jsonb, status = $5, result_snapshot = $6::jsonb
      where candidate_id=$1::uuid and preparation_id=$2::uuid and track_id=$3 and id=$7::uuid and status='in-progress' returning id`,
    [...scope, JSON.stringify(session), session.status, result ? JSON.stringify(result) : null, session.id]
  );
  if (!changed.rows[0]) throw new Error("Timed practice update lost its scope");
}
// Read under the same owner/preparation lock order as workspace(). This prevents
// a preparation change from exposing old-scope history between lookup and read.
async function scopedHistory<T>(pool: NeonCandidatePool, candidateId: string,
  work: (client: NeonCandidateClient, scope: [string, string, ExamTrack]) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const owner = await client.query('select id from auth."user" where id=$1::uuid for share', [candidateId]);
    if (!owner.rows[0]) throw new TimedPracticeError(404,"Compte introuvable.");
    const preparation = await client.query(
      "select id,track from app_private.candidate_preparations where candidate_id=$1::uuid and status='active' for share", [candidateId]);
    if (!preparation.rows[0]) throw new TimedPracticeError(409,"Configure d'abord ta préparation.");
    const result = await work(client,[candidateId,String(preparation.rows[0].id),parseTrack(preparation.rows[0].track)]);
    await client.query("commit");
    return result;
  } catch (error) {
    try { await client.query("rollback"); } catch { /* preserve original error */ }
    throw error;
  } finally { client.release(); }
}

// No session_snapshot, private_versions or full result in the history list.
const closedSummary = `id, track_id, subject, status, started_at,
  result_snapshot->>'finalizedAt' as finalized_at,
  result_snapshot->>'accuracyPercent' as accuracy_percent,
  result_snapshot->>'correctAnswers' as correct_answers,
  result_snapshot->>'scoredQuestions' as scored_questions,
  result_snapshot->>'invalidatedQuestions' as invalidated_questions`;
function historyEntry(row: Row): TimedPracticeHistoryEntry {
  const status = row.status;
  const subject = row.subject;
  if ((status !== "submitted" && status !== "expired") || (subject !== "reading" && subject !== "specialty"))
    throw new Error("Invalid closed training session");
  const scored = Number(row.scored_questions), correct = Number(row.correct_answers);
  const invalidated = Number(row.invalidated_questions), accuracy = Number(row.accuracy_percent);
  if ([row.scored_questions,row.correct_answers,row.invalidated_questions,row.accuracy_percent].some(v=>v==null)
    || ![scored,correct,invalidated,accuracy].every(Number.isSafeInteger) || scored<0 || correct<0 || correct>scored || invalidated<0 || accuracy<0 || accuracy>100)
    throw new Error("Invalid persisted training result");
  return { sessionId:String(row.id),track:parseTrack(row.track_id),subject,status,
    startedAt:new Date(row.started_at as string | Date).toISOString(),
    finalizedAt:new Date(String(row.finalized_at)).toISOString(),
    scorePercent:scored ? accuracy : null, correctAnswers:correct,scoredQuestions:scored,invalidatedQuestions:invalidated };
}
export function createNeonCandidateTimedPracticeRepository(pool: NeonCandidatePool) {
  return {
    async history(candidateId: string, cursor?: string): Promise<TimedPracticeHistoryPage> {
      return scopedHistory(pool,candidateId,async (client,scope)=>{
        // A cursor is only a closed session in the very same active scope. The
        // tuple comparison stays in PostgreSQL (no timestamp precision loss).
        if (cursor) {
          const anchor = await client.query(`select id from app_private.candidate_timed_practice
            where candidate_id=$1::uuid and preparation_id=$2::uuid and track_id=$3 and id=$4::uuid
              and status in ('submitted','expired')`,[...scope,cursor]);
          if (!anchor.rows[0]) throw new TimedPracticeError(404,"Page d'historique introuvable.");
        }
        const history = await client.query(`select ${closedSummary} from app_private.candidate_timed_practice
          where candidate_id=$1::uuid and preparation_id=$2::uuid and track_id=$3 and status in ('submitted','expired')
            and ($4::uuid is null or (started_at,id)<(select a.started_at,a.id from app_private.candidate_timed_practice a
              where a.candidate_id=$1::uuid and a.preparation_id=$2::uuid and a.track_id=$3 and a.id=$4::uuid and a.status in ('submitted','expired')))
          order by started_at desc,id desc limit $5`,[...scope,cursor??null,TIMED_HISTORY_PAGE_SIZE+1]);
        const entries=history.rows.slice(0,TIMED_HISTORY_PAGE_SIZE).map(historyEntry);
        return {entries,nextCursor:history.rows.length>TIMED_HISTORY_PAGE_SIZE?entries[entries.length-1].sessionId:null};
      });
    },
    async historyDetail(candidateId: string, sessionId: string): Promise<TimedPracticeHistoryDetail> {
      return scopedHistory(pool,candidateId,async(client,scope)=>{
        const detail=await client.query(`select ${closedSummary},result_snapshot from app_private.candidate_timed_practice
          where candidate_id=$1::uuid and preparation_id=$2::uuid and track_id=$3 and id=$4::uuid and status in ('submitted','expired')`,
          [...scope,sessionId]);
        const row=detail.rows[0];
        if (!row) throw new TimedPracticeError(404,"Correction introuvable dans ta préparation active.");
        const entry=historyEntry(row);
        const result=parse<TimedPracticeResult>(row.result_snapshot);
        if (!result || result.sessionId!==entry.sessionId || result.track!==entry.track || result.status!==entry.status)
          throw new Error("Training history result scope mismatch");
        // Persisted correction only. Never recalculate from today's question bank.
        return {entry,result};
      });
    },
    async workspace(candidateId: string, action?: TimedPracticeAction): Promise<TimedPracticeWorkspace> {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const owner = await client.query('select id from auth."user" where id=$1::uuid for update', [candidateId]);
        if (!owner.rows[0]) throw new TimedPracticeError(404, "Compte introuvable.");
        const preparation = await client.query(
          "select id, track from app_private.candidate_preparations where candidate_id=$1::uuid and status='active' for share", [candidateId]
        );
        if (!preparation.rows[0]) throw new TimedPracticeError(409, "Configure d'abord ta préparation.");
        const track = parseTrack(preparation.rows[0].track);
        const scope = [candidateId, preparation.rows[0].id, track];
        const coverage = await client.query(`select q.domain_id, count(*)::int as count
          from app_private.questions q join app_private.question_versions v on v.question_id=q.id and v.version=q.current_version
          where q.track_id=$1 and q.status='published' group by q.domain_id`, [track]);
        const availability = buildTimedPracticeAvailability(track, Object.fromEntries(coverage.rows.map(r => [String(r.domain_id), Number(r.count)])));
        const latest = await client.query(`select id, subject, session_snapshot, private_versions, result_snapshot from app_private.candidate_timed_practice
          where candidate_id=$1::uuid and preparation_id=$2::uuid and track_id=$3
          order by (status='in-progress') desc, started_at desc, id desc limit 1 for update`, scope);
        const row = latest.rows[0];
        let session = row ? parse<MockExamSession>(row.session_snapshot) : null;
        let result = row && row.result_snapshot ? parse<TimedPracticeResult>(row.result_snapshot) : null;
        let subject = row ? row.subject as TimedPracticeSubject : null;
        let now = await serverNow(client);
        if (action && action.action !== "start" && session?.id !== action.sessionId) throw new TimedPracticeError(404,"Séance introuvable dans ta préparation active.");
        if (session?.status === "in-progress" && getMockExamProgress(session, now).status === "expired") {
          ({ session, result } = await finalize(client, session, parse(row.private_versions), now));
          await persist(client, scope, session, result);
        }
        if (action?.action === "start" && session?.status !== "in-progress") {
          const selected = availability.practice.find(p => p.subject === action.subject);
          if (!selected?.available) throw new TimedPracticeError(409,"Pas encore assez de questions publiées pour cette séance.");
          // Randomized, prioritise a first question per chapter before repeats.
          const bank = await client.query(`with choices as (
            select q.id,q.track_id,q.domain_id,q.chapter_id,q.learning_objective_id,
              v.version,v.prompt,v.explanation,v.correct_option_id,v.difficulty,v.estimated_seconds,
              row_number() over(partition by q.chapter_id order by random()) as chapter_rank
            from app_private.questions q join app_private.question_versions v on v.question_id=q.id and v.version=q.current_version
            where q.track_id=$1 and q.status='published' and (q.domain_id='text-document')=$2
          ), selected as (select * from choices order by chapter_rank,random() limit $3)
          select s.*, (select jsonb_agg(jsonb_build_object('id',o.id,'text',o.option_text) order by random())
            from app_private.question_options o where o.question_id=s.id and o.version=s.version) as options,
            (select coalesce(jsonb_agg(jsonb_build_object('title',r.title,'issuer',r.issuer,'reference',r.reference,'url',r.url,'verifiedAt',r.verified_at::text,'type',r.source_type) order by r.id),'[]'::jsonb) from app_private.question_sources r where r.question_id=s.id and r.version=s.version) as sources from selected s`,
            [track, action.subject === "reading", selected.questionCount]);
          if (bank.rows.length !== selected.questionCount) throw new TimedPracticeError(409,"La banque publiée a changé. Actualise la page.");
          const versions = bank.rows.map(fromBank);
          now = await serverNow(client);
          subject = action.subject;
          session = createTimedPracticeSession({ id: randomUUID(), startedAt: now, track, subject, questions: versions });
          result = null;
          await client.query(`insert into app_private.candidate_timed_practice
            (candidate_id,preparation_id,track_id,id,subject,status,started_at,session_snapshot,private_versions)
            values ($1::uuid,$2::uuid,$3,$4::uuid,$5,'in-progress',$6::timestamptz,$7::jsonb,$8::jsonb)`,
            [...scope,session.id,subject,now,JSON.stringify(session),JSON.stringify(versions)]);
        } else if (action?.action === "answer" && session?.status === "in-progress") {
          try { session = recordMockExamAnswer(session, { questionId: action.questionId, selectedOptionId: action.selectedOptionId, answeredAt: now }); }
          catch { throw new TimedPracticeError(400,"Cette réponse n'appartient pas à la séance."); }
          await persist(client, scope, session, null);
        } else if (action?.action === "submit" && session?.status === "in-progress") {
          ({ session, result } = await finalize(client, session, parse(row.private_versions), now));
          await persist(client, scope, session, result);
        }
        const current = session && subject ? timedPracticeView(subject, session, now, result) : null;
        await client.query("commit");
        return { availability, current };
      } catch (error) {
        try { await client.query("rollback"); } catch { /* preserve original error */ }
        throw error;
      } finally { client.release(); }
    }
  };
}
