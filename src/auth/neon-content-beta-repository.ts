import type {NeonCandidatePool,NeonCandidateClient} from "./neon-candidate-practice-repository";
import {BetaError,type BetaWorkspace,type BetaKey,type BetaCard,type BetaLesson,type BetaQuestion,type BetaAnswer} from "../planning/content-beta";
import {validateLessonDraft} from "../planning/lessons";
import {candidateSources} from "../planning/content-source";
import type {ExamTrack} from "../planning/types";
type Row=Record<string,unknown>;
const inaccessible=()=>new BetaError(404,"Ce contenu provisoire n’est pas accessible dans ta voie ou cette version.");
function json<T>(v:unknown):T{return(typeof v==="string"?JSON.parse(v):v) as T}
async function scoped<T>(pool:NeonCandidatePool,actor:string,work:(c:NeonCandidateClient,track:ExamTrack)=>Promise<T>){const c=await pool.connect();try{await c.query("begin");const owner=await c.query('select id from auth."user" where id=$1::uuid for share',[actor]);if(!owner.rows[0])throw inaccessible();const r=await c.query("select track from app_private.candidate_preparations where candidate_id=$1::uuid and status='active' for share",[actor]);const t=r.rows[0]?.track;if(t!=="external-classic"&&t!=="external-spv")throw new BetaError(409,"Configure d’abord ta préparation.");const result=await work(c,t);await c.query("commit");return result;}catch(e){try{await c.query("rollback")}catch{}throw e;}finally{c.release()}}
function card(r:Row,kind:BetaKey["kind"]):BetaCard{if(typeof r.title!=="string"||!r.title.trim()||typeof r.chapter_id!=="string"||typeof r.domain_id!=="string")throw Error("Invalid beta metadata");return {kind,id:String(r.target_key),version:Number(r.version),chapterId:r.chapter_id,domainId:r.domain_id,title:r.title};}
const questionRows=`from app_private.active_content_beta_releases b join app_private.questions q on q.id::text=b.target_key and q.track_id=b.track_id and q.current_version=b.version join app_private.question_versions v on v.question_id=q.id and v.version=b.version where b.kind='question' and b.track_id=$1`;
const lessonRows=`from app_private.active_content_beta_releases b join app_private.lesson_versions l on l.id::text=b.target_key and l.track_id=b.track_id and l.version=b.version where b.kind='lesson' and b.track_id=$1`;
const optionProjection=`(select jsonb_agg(jsonb_build_object('id',o.id,'text',o.option_text) order by o.position) from app_private.question_options o where o.question_id=q.id and o.version=v.version) as options`;
function options(r:Row){const parsed=json<BetaQuestion["options"]>(r.options);if(!Array.isArray(parsed)||parsed.length!==4||new Set(parsed.map(o=>o.id)).size!==4||parsed.some(o=>typeof o.id!=="string"||typeof o.text!=="string"||!o.text.trim()))throw Error("Invalid beta options");return parsed.map(o=>({id:o.id,text:o.text}));}
export function createNeonContentBetaRepository(pool:NeonCandidatePool){return {
 async workspace(actor:string):Promise<BetaWorkspace>{return scoped(pool,actor,async(c,track)=>{
  const lessons=await c.query(`select b.target_key,b.version,l.chapter_id,l.domain_id,l.content->>'title' as title ${lessonRows} order by l.domain_id,l.chapter_id limit 200`,[track]);
  const questions=await c.query(`select b.target_key,b.version,q.chapter_id,q.domain_id,left(v.prompt,160) as title ${questionRows} order by q.domain_id,q.chapter_id,q.stable_key limit 200`,[track]);
  const mock=await c.query("select count(*)::int as n from app_private.active_content_beta_releases where kind='mock' and track_id=$1",[track]);
  return {track,lessons:lessons.rows.map(r=>card(r,"lesson")),questions:questions.rows.map(r=>card(r,"question")),mockCount:Number(mock.rows[0]?.n??0)};
 });},
 async detail(actor:string,key:BetaKey):Promise<BetaLesson|BetaQuestion>{return scoped(pool,actor,async(c,track)=>{
  if(key.kind==="lesson"){
   const r=await c.query(`select b.target_key,b.version,l.chapter_id,l.domain_id,l.content ${lessonRows} and b.target_key=$2 and b.version=$3`,[track,key.id,key.version]);const row=r.rows[0];if(!row)throw inaccessible();
   const lesson=validateLessonDraft({track,domainId:String(row.domain_id),chapterId:String(row.chapter_id),version:Number(row.version),content:json(row.content)});
   return {kind:"lesson",id:key.id,version:key.version,chapterId:lesson.chapterId,content:lesson.content};
  }
  const r=await c.query(`select b.target_key,b.version,q.chapter_id,v.prompt,${optionProjection} ${questionRows} and b.target_key=$2 and b.version=$3`,[track,key.id,key.version]);const row=r.rows[0];if(!row)throw inaccessible();
  return {kind:"question",id:key.id,version:key.version,chapterId:String(row.chapter_id),prompt:String(row.prompt),options:options(row)};
 });},
 async answer(actor:string,id:string,version:number,selectedOptionId:string):Promise<BetaAnswer>{return scoped(pool,actor,async(c,track)=>{
  const r=await c.query(`select v.correct_option_id,v.explanation,${optionProjection},(select coalesce(jsonb_agg(jsonb_build_object('title',s.title,'issuer',s.issuer,'reference',s.reference,'url',s.url,'verifiedAt',s.verified_at::text,'type',s.source_type) order by s.id),'[]'::jsonb) from app_private.question_sources s where s.question_id=q.id and s.version=v.version) as sources ${questionRows} and b.target_key=$2 and b.version=$3`,[track,id,version]);const row=r.rows[0];if(!row)throw inaccessible();
  const available=options(row);if(!available.some(o=>o.id===selectedOptionId))throw new BetaError(400,"Cette réponse n’appartient pas à la question.");const correctOptionId=String(row.correct_option_id);if(!available.some(o=>o.id===correctOptionId))throw Error("Invalid beta answer");
  return {correct:selectedOptionId===correctOptionId,correctOptionId,explanation:String(row.explanation),sources:candidateSources(row.sources)};
 });}
}}
