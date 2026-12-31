import { randomUUID } from "node:crypto";
import { getTrackPedagogicalCatalog } from "./catalog";
import { assertBankQuestionValid, type BankQuestion } from "./question-bank";

/**
 * Prepare an idempotent SQL import for an explicitly selected environment.
 * Existing stable keys (including reviewed/published/edited versions) are never
 * changed. Only first-version drafts without reviews can be imported.
 * The caller must execute in a single transaction with the deferred answer FK.
 */
export function buildDraftImport(questions: readonly BankQuestion[]) {
  const keys=new Set<string>();
  const rows=questions.map(question=>{
    assertBankQuestionValid(question,getTrackPedagogicalCatalog(question.track));
    if (question.status!=="draft" || question.reviews.length || question.currentVersion!==1 || question.versions.length!==1)
      throw new Error("Import restricted to new, unreviewed first-version drafts");
    if (keys.has(question.id)) throw new Error("Duplicate draft stable key");
    keys.add(question.id);
    const version=question.versions[0];
    const options=version.options.map((o,i)=>({id:randomUUID(),source_id:o.id,text:o.text,position:i+1}));
    return {
      id:randomUUID(),stable_key:question.id,track:question.track,domain:question.domainId,chapter:question.chapterId,objective:question.learningObjectiveId,
      prompt:version.prompt,explanation:version.explanation,difficulty:version.difficulty,seconds:version.estimatedSeconds,
      correct_option_id:options.find(o=>o.source_id===version.correctOptionId)!.id,
      options:options.map(({id,text,position})=>({id,text,position})),
      sources:version.sources.map(s=>({type:s.type.replaceAll("-","_"),title:s.title,issuer:s.issuer,reference:s.reference,url:s.url??null,
        published_at:s.publishedAt??null,verified_at:s.verifiedAt,license_note:s.licenseNote??null}))
    };
  });
  return {
    text:`with input as (
      select * from jsonb_to_recordset($1::jsonb) as row(
        id uuid, stable_key text, track text, domain text, chapter text, objective text, prompt text, explanation text,
        difficulty smallint, seconds integer, correct_option_id uuid, options jsonb, sources jsonb)
    ), inserted as (
      insert into app_private.questions(id,stable_key,track_id,domain_id,chapter_id,learning_objective_id,status,current_version)
      select id,stable_key,track,domain,chapter,objective,'draft',1 from input
      on conflict (stable_key) do nothing returning id,stable_key
    ), versions as (
      insert into app_private.question_versions(question_id,version,prompt,explanation,difficulty,estimated_seconds,correct_option_id)
      select i.id,1,i.prompt,i.explanation,i.difficulty,i.seconds,i.correct_option_id from input i join inserted q using(id)
      returning question_id,version
    ), options as (
      insert into app_private.question_options(id,question_id,version,option_text,position)
      select o.id,i.id,1,o.text,o.position from input i join versions v on v.question_id=i.id
      cross join lateral jsonb_to_recordset(i.options) as o(id uuid,text text,position smallint)
      returning id
    ), sources as (
      insert into app_private.question_sources(question_id,version,source_type,title,issuer,reference,url,published_at,verified_at,license_note)
      select i.id,1,s.type,s.title,s.issuer,s.reference,s.url,s.published_at,s.verified_at,s.license_note
      from input i join versions v on v.question_id=i.id cross join lateral jsonb_to_recordset(i.sources)
        as s(type text,title text,issuer text,reference text,url text,published_at date,verified_at date,license_note text)
      returning id
    )
    select (select count(*) from input)::int as requested,
      (select count(*) from inserted)::int as inserted,
      (select count(*) from versions)::int as versions,
      (select count(*) from options)::int as options,
      (select count(*) from sources)::int as sources`,
    values:[JSON.stringify(rows)]
  };
}
