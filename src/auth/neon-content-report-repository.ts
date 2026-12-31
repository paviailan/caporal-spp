import type {NeonCandidatePool,NeonCandidateClient} from "./neon-candidate-practice-repository";
import {ContentReportError,type ContentReportSubmission,type ContentReportRow,type ContentReportKind,type ContentReportCategory} from "../planning/content-report";
import type {ExamTrack} from "../planning/types";
import {ANNALE_CATALOGUE_VERSION,getOfficialAnnaleCatalogue} from "../planning/official-annales";
import {ORAL_GUIDE_VERSION,ORAL_CRITERIA,oralTopics} from "../planning/oral-practice";
import {PHYSICAL_FORMAT} from "../planning/physical-practice";

type Row=Record<string,unknown>;
const notFound=()=>new ContentReportError(404,"Ce contenu n’est pas accessible dans ta préparation.");
const forbidden=()=>new ContentReportError(403,"Cette action est réservée à l’équipe éditoriale.");
function iso(v:unknown){return new Date(v as string|Date).toISOString()}
function map(r:Row,actor?:string,canEdit=false):ContentReportRow{
 const status=r.resolved_at==null;
 return {id:String(r.id),kind:r.kind as ContentReportKind,track:String(r.track_id),targetKey:String(r.target_key),versionRef:String(r.version_ref),itemKey:String(r.item_key),title:String(r.title),category:r.category as ContentReportCategory,description:String(r.description),createdAt:iso(r.created_at),resolution:r.resolution==null?null:String(r.resolution),resolvedAt:status?null:iso(r.resolved_at),...(actor?{canResolve:canEdit&&status&&r.reporter_id!==actor}:{})};
}
async function tx<T>(pool:NeonCandidatePool,work:(c:NeonCandidateClient)=>Promise<T>){const c=await pool.connect();try{await c.query("begin");const r=await work(c);await c.query("commit");return r;}catch(e){try{await c.query("rollback")}catch{}throw e;}finally{c.release()}}
async function roles(c:NeonCandidateClient,actor:string){const r=await c.query("select role from app_private.user_roles where user_id=$1::uuid and revoked_at is null for share",[actor]);return r.rows.map(v=>String(v.role));}
const selectFields=`r.id,r.reporter_id,r.track_id,r.kind,r.target_key,r.version_ref,r.item_key,r.title,r.category,r.description,r.created_at,x.resolution,x.resolved_at`;
const joined=`from app_private.content_reports r left join app_private.content_report_resolutions x on x.report_id=r.id`;
interface Target {targetKey:string;versionRef:string;itemKey:string;title:string}
const target=(row:Row|undefined):Target=>{if(!row||row.target_key==null||row.version_ref==null||typeof row.title!=="string"||!row.title.trim())throw notFound();return {targetKey:String(row.target_key),versionRef:String(row.version_ref),itemKey:String(row.item_key??""),title:row.title.slice(0,3000)}};
async function resolveTarget(c:NeonCandidateClient,scope:[string,string,ExamTrack],input:ContentReportSubmission):Promise<Target>{
 const track=scope[2];
 if(input.kind==="beta-lesson"){
  const r=await c.query(`select b.target_key,b.version::text as version_ref,l.chapter_id as item_key,l.content->>'title' as title from app_private.active_content_beta_releases b join app_private.lesson_versions l on l.id::text=b.target_key and l.track_id=b.track_id and l.version=b.version where b.kind='lesson' and b.track_id=$1 and b.target_key=$2 and b.version=$3`,[track,input.contentId,input.version]);return target(r.rows[0]);
 }
 if(input.kind==="beta-question"){
  const r=await c.query(`select b.target_key,b.version::text as version_ref,'' as item_key,v.prompt as title from app_private.active_content_beta_releases b join app_private.questions q on q.id::text=b.target_key and q.track_id=b.track_id join app_private.question_versions v on v.question_id=q.id and v.version=b.version where b.kind='question' and b.track_id=$1 and b.target_key=$2 and b.version=$3`,[track,input.contentId,input.version]);return target(r.rows[0]);
 }
 if(input.kind==="lesson"){
  const r=await c.query(`select id::text as target_key,version::text as version_ref,chapter_id as item_key,content->>'title' as title from app_private.lesson_versions where id=$1::uuid and track_id=$2 and published_at is not null and status in ('published','archived')`,[input.lessonId,track]);return target(r.rows[0]);
 }
 if(input.kind==="timed-question"){
  const r=await c.query(`select q->>'id' as target_key,q->>'version' as version_ref,'' as item_key,q->>'prompt' as title from app_private.candidate_timed_practice s cross join lateral jsonb_array_elements(s.session_snapshot->'parts') p cross join lateral jsonb_array_elements(p->'questions') q where s.candidate_id=$1::uuid and s.preparation_id=$2::uuid and s.track_id=$3 and s.id=$4::uuid and q->>'id'=$5`,[...scope,input.sessionId,input.questionId]);return target(r.rows[0]);
 }
 if(input.kind==="diagnostic-question"){
  const r=await c.query(`select q->>'id' as target_key,q->>'version' as version_ref,'' as item_key,q->>'prompt' as title from app_private.candidate_diagnostic_sessions s cross join lateral jsonb_array_elements(s.question_snapshot) q where s.candidate_id=$1::uuid and s.preparation_id=$2::uuid and s.track_id=$3 and s.id=$4::uuid and q->>'id'=$5`,[...scope,input.sessionId,input.questionId]);return target(r.rows[0]);
 }
 if(input.kind==="mock-question"||input.kind==="beta-mock-question"){
  const table=input.kind==="beta-mock-question"?"app_private.candidate_beta_mock_sessions":"app_private.candidate_full_mock_sessions";
  const r=await c.query(`select s.subject_id as target_key,s.version::text as version_ref,q->>'id' as item_key,q->>'prompt' as title from ${table} s cross join lateral jsonb_array_elements(s.part_snapshot->'questions') q where s.candidate_id=$1::uuid and s.preparation_id=$2::uuid and s.track_id=$3 and s.id=$4::uuid and q->>'id'=$5`,[...scope,input.sessionId,input.questionId]);return target(r.rows[0]);
 }
 if(input.kind==="annale"){
  const cat=getOfficialAnnaleCatalogue(track),resource=cat.sets.flatMap(s=>s.parts).find(r=>r.id===input.resourceId),ref=cat.references.find(r=>r.id===input.resourceId);
  if(resource)return {targetKey:resource.id,versionRef:ANNALE_CATALOGUE_VERSION,itemKey:"",title:`${resource.year} · ${resource.title} · ${resource.organizer}`};
  if(ref)return {targetKey:ref.id,versionRef:ANNALE_CATALOGUE_VERSION,itemKey:"",title:ref.title};throw notFound();
 }
 if(input.kind==="oral-topic"){
  const topic=oralTopics(track).find(t=>t.id===input.resourceId),criterion=ORAL_CRITERIA.find(t=>t.id===input.resourceId);
  if(topic||criterion||input.resourceId==="format")return {targetKey:input.resourceId,versionRef:ORAL_GUIDE_VERSION,itemKey:"",title:topic?.title??criterion?.title??"Format réglementaire de l’oral"};throw notFound();
 }
 if(input.kind==="physical-format"){
  const event=PHYSICAL_FORMAT.events.find(e=>e.kind===input.resourceId);if(event||input.resourceId==="format")return {targetKey:input.resourceId,versionRef:PHYSICAL_FORMAT.verifiedAt,itemKey:"",title:event?.title??"Format réglementaire des épreuves physiques"};throw notFound();
 }
 throw notFound();
}
export function createNeonContentReportRepository(pool:NeonCandidatePool){return {
 async submit(actor:string,input:ContentReportSubmission){return tx(pool,async c=>{
  const owner=await c.query('select id from auth."user" where id=$1::uuid for update',[actor]);if(!owner.rows[0])throw notFound();
  const p=await c.query("select id,track from app_private.candidate_preparations where candidate_id=$1::uuid and status='active' for share",[actor]);const prep=p.rows[0];if(!prep)throw new ContentReportError(409,"Configure d’abord ta préparation.");
  const track=prep.track;if(track!=="external-classic"&&track!=="external-spv")throw notFound();const scope:[string,string,ExamTrack]=[actor,String(prep.id),track];
  const t=await resolveTarget(c,scope,input),keys=[actor,track,input.kind,t.targetKey,t.versionRef,t.itemKey];
  const existing=await c.query(`select ${selectFields} ${joined} where r.reporter_id=$1::uuid and r.track_id=$2 and r.kind=$3 and r.target_key=$4 and r.version_ref=$5 and r.item_key=$6`,keys);
  if(existing.rows[0])return {id:String(existing.rows[0].id),duplicate:true};
  const count=await c.query("select count(*)::int as n from app_private.content_reports where reporter_id=$1::uuid and created_at>=clock_timestamp()-interval '24 hours'",[actor]);if(Number(count.rows[0]?.n)>=50)throw new ContentReportError(429,"Trop de signalements aujourd’hui. Réessaie demain.");
  const inserted=await c.query(`insert into app_private.content_reports(reporter_id,preparation_id,track_id,kind,target_key,version_ref,item_key,title,category,description) values($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,[...scope,input.kind,t.targetKey,t.versionRef,t.itemKey,t.title,input.category,input.description]);
  if(!inserted.rows[0])throw Error("Report insert failed");return {id:String(inserted.rows[0].id),duplicate:false};
 });},
 async own(actor:string){return tx(pool,async c=>{const r=await c.query(`select ${selectFields} ${joined} where r.reporter_id=$1::uuid order by r.created_at desc,r.id desc limit 100`,[actor]);return r.rows.map(r=>map(r));});},
 async queue(actor:string,filter:"open"|"resolved"|"all",offset:number){return tx(pool,async c=>{const permitted=await roles(c,actor),canEdit=permitted.some(r=>r==="editor"||r==="admin");if(!canEdit&&!permitted.includes("expert_validator"))throw forbidden();const r=await c.query(`select ${selectFields} ${joined} where ($1='all' or ($1='open' and x.report_id is null) or ($1='resolved' and x.report_id is not null)) order by r.created_at desc,r.id desc limit 51 offset $2`,[filter,offset]);return {entries:r.rows.slice(0,50).map(r=>map(r,actor,canEdit)),nextOffset:r.rows.length>50?offset+50:null};});},
 async resolve(actor:string,reportId:string,resolution:string){return tx(pool,async c=>{const permitted=await roles(c,actor);if(!permitted.some(r=>r==="editor"||r==="admin"))throw forbidden();const r=await c.query("select reporter_id from app_private.content_reports where id=$1::uuid for share",[reportId]);if(!r.rows[0])throw new ContentReportError(404,"Signalement introuvable.");if(r.rows[0].reporter_id===actor)throw forbidden();const inserted=await c.query("insert into app_private.content_report_resolutions(report_id,resolved_by,resolution) values($1::uuid,$2::uuid,$3) on conflict(report_id) do nothing returning report_id",[reportId,actor,resolution]);if(!inserted.rows[0])throw new ContentReportError(409,"Ce signalement a déjà été traité.");return {id:reportId};});}
}}
