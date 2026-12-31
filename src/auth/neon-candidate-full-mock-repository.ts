import {candidateSources} from "../planning/content-source";
import {randomUUID} from "node:crypto";
import type {NeonCandidatePool,NeonCandidateClient} from "./neon-candidate-practice-repository";
import {validateFullMockDraft,type FullMockDraft,type FullMockPartId,type MockPartDraft,type MockOptionId} from "../planning/full-mock-subject";
import {FullMockSessionError,gradeFullMockPart,normalizeMockChoices,projectFullMockSession,setMockAnswer,summarizeFullMock,type FullMockAnswers,type FullMockResult,type FullMockSession,type FullMockSubjectCard,type FullMockSummary,type FullMockWorkspace} from "../planning/full-mock-session";
import type {ExamTrack} from "../planning/types";
import {fullMockPartAllowed,fullMockSpecialty,fullMockQuestionRange,isFullMockPartId} from "../planning/full-mock-format";

export type FullMockAction=
 |{action:"start";preparationId:string;subjectId:string;version:number;partId:FullMockPartId}
 |{action:"answer";preparationId:string;sessionId:string;questionId:string;selectedOptionIds:MockOptionId[]}
 |{action:"submit"|"result";preparationId:string;sessionId:string};

type Row=Record<string,unknown>;
const fields="id,subject_id,version,subject_title,part_id,part_snapshot,answers,status,started_at,finished_at,result_snapshot,(statement_timestamp()>=started_at+interval '60 minutes') as deadline_reached";
type MockMode="published"|"beta";
const sessionTables={published:"app_private.candidate_full_mock_sessions",beta:"app_private.candidate_beta_mock_sessions"} as const;
type SessionTable=typeof sessionTables[MockMode];
const scopePredicate="candidate_id=$1::uuid and preparation_id=$2::uuid and track_id=$3 and id=$4::uuid";
function json<T>(v:unknown):T{return (typeof v==="string"?JSON.parse(v):v) as T}
function iso(v:unknown){return new Date(v as string|Date).toISOString()}
function mapSession(r:Row):FullMockSession{
 const part=json<MockPartDraft>(r.part_snapshot),answers=json<FullMockAnswers>(r.answers);
 if(!part||part.id!==r.part_id||part.durationMinutes!==60||!Array.isArray(part.questions)||!part.questions.length||!Array.isArray(part.documents)||!answers||typeof answers!=="object"||Array.isArray(answers))throw new Error("Invalid stored mock");
 for(const [id,choices] of Object.entries(answers)){if(!part.questions.some(q=>q.id===id))throw new Error("Invalid stored mock answer");normalizeMockChoices(choices)}
 const status=r.status;if(status!=="in-progress"&&status!=="submitted"&&status!=="expired")throw new Error("Invalid mock status");
 const result=r.result_snapshot?json<FullMockResult>(r.result_snapshot):null;
 if(status==="in-progress"?result!==null:(!result||result.gradingVersion!=="exact-set-v1"||!Array.isArray(result.items)))throw new Error("Invalid stored mock result");
 return {id:String(r.id),subjectId:String(r.subject_id),version:Number(r.version),subjectTitle:String(r.subject_title),part,answers,status,startedAt:iso(r.started_at),finishedAt:r.finished_at?iso(r.finished_at):null,result};
}
async function close(c:NeonCandidateClient,scope:unknown[],s:FullMockSession,onlyExpired:boolean,tableName:SessionTable):Promise<FullMockSession>{
 const result=gradeFullMockPart(s.part,s.answers);
 const changed=await c.query(`update ${tableName} set
  status=case when statement_timestamp()>=started_at+interval '60 minutes' then 'expired' else 'submitted' end,
  finished_at=case when statement_timestamp()>=started_at+interval '60 minutes' then started_at+interval '60 minutes' else greatest(started_at,statement_timestamp()) end,
  result_snapshot=$5::jsonb where ${scopePredicate} and status='in-progress' and (not $6::boolean or statement_timestamp()>=started_at+interval '60 minutes')
  returning ${fields}`,[...scope,s.id,JSON.stringify(result),onlyExpired]);
 if(!changed.rows[0])throw new FullMockSessionError(409,"Ce chronomètre a changé. Actualise.");
 return mapSession(changed.rows[0]);
}
function cardRow(row:Row,track:ExamTrack):FullMockSubjectCard{
 const raw=json<FullMockSubjectCard["parts"]>(row.parts);
 if(!Array.isArray(raw)||raw.length!==2||raw[0].id!=="text-document-qcm"||raw[1].id!==fullMockSpecialty(track)||
 raw.some((p,i)=>p.durationMinutes!==60||typeof p.title!=="string"||!p.title||!Number.isInteger(p.questionCount)||p.questionCount<fullMockQuestionRange(p.id)[0]||p.questionCount>fullMockQuestionRange(p.id)[1]))throw new Error("Invalid published subject metadata");
 return {id:String(row.subject_id),version:Number(row.version),title:String(row.title),parts:raw.map(p=>({id:p.id,title:p.title,durationMinutes:60,questionCount:p.questionCount}))};
}
function summaryRow(row:Row):FullMockSummary{
 const status=row.status,partId=row.part_id;
 if((status!=="submitted"&&status!=="expired")||!isFullMockPartId(partId))throw new Error("Invalid mock history");
 return {id:String(row.id),subjectId:String(row.subject_id),version:Number(row.version),subjectTitle:String(row.subject_title),partId,status,startedAt:iso(row.started_at),finishedAt:iso(row.finished_at),points:Number(row.points),total:Number(row.total),percentage:Number(row.percentage)};
}
const publishedQuery=`from app_private.full_mock_subject_publications p
 join app_private.full_mock_subject_drafts d on d.subject_id=p.subject_id and d.version=p.version
 where p.track=$1 and not exists(select from app_private.full_mock_subject_publications newer where newer.subject_id=p.subject_id and newer.version>p.version)
 and not exists(select from app_private.full_mock_subject_withdrawals w where w.subject_id=p.subject_id and w.version=p.version)`;
const betaQuery=`from (select target_key as subject_id,version,track_id as track,released_at as published_at from app_private.active_content_beta_releases where kind='mock') p
 join app_private.full_mock_subject_drafts d on d.subject_id=p.subject_id and d.version=p.version and d.track=p.track
 where p.track=$1`;
const publishedSources=`from app_private.full_mock_subject_drafts d join app_private.full_mock_subject_publications p on p.subject_id=d.subject_id and p.version=d.version and p.track=d.track where d.track=$1 and d.subject_id=$2 and d.version=$3`;
const betaSources=`from app_private.full_mock_subject_drafts d join app_private.beta_mock_release_history p on p.target_key=d.subject_id and p.version=d.version and p.track_id=d.track where d.track=$1 and d.subject_id=$2 and d.version=$3`;
/** Mode is fixed by the server route's composition, never by request data. */
export function createNeonCandidateFullMockRepository(pool:NeonCandidatePool,mode:MockMode="published"){
 const provisional=mode==="beta",tableName=sessionTables[mode],table=`from ${tableName} where candidate_id=$1::uuid and preparation_id=$2::uuid and track_id=$3`,catalogQuery=provisional?betaQuery:publishedQuery,sourceQuery=provisional?betaSources:publishedSources;
 return {async workspace(candidateId:string,action?:FullMockAction):Promise<FullMockWorkspace>{
  const c=await pool.connect();
  try{
   await c.query("begin");
   const owner=await c.query('select id from auth."user" where id=$1::uuid for update',[candidateId]);
   if(!owner.rows[0])throw new FullMockSessionError(404,"Compte introuvable.");
   const p=await c.query("select id,track from app_private.candidate_preparations where candidate_id=$1::uuid and status='active' for share",[candidateId]);
   const prep=p.rows[0];if(!prep)throw new FullMockSessionError(409,"Configure d'abord ta préparation.");
   const preparationId=String(prep.id),track=prep.track;
   if(track!=="external-classic"&&track!=="external-spv")throw new Error("Invalid track");
   const scope=[candidateId,preparationId,track];
   if(action&&action.preparationId!==preparationId)throw new FullMockSessionError(404,"Préparation introuvable.");
   const r=await c.query(`select ${fields} ${table} and status='in-progress' for update`,scope);
   let active=r.rows[0]?mapSession(r.rows[0]):null,closed:FullMockSession|null=null;
   if(active&&r.rows[0].deadline_reached===true){closed=await close(c,scope,active,true,tableName);active=null;}
   if(action?.action==="start"){
    if(active)throw new FullMockSessionError(409,"Une épreuve est déjà en cours.");
    if(!fullMockPartAllowed(track,action.partId))throw new FullMockSessionError(404,"Épreuve introuvable dans ta voie.");
    await c.query("select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||$1::text,0))",[action.subjectId]);
    const q=await c.query(`select d.content ${catalogQuery} and p.subject_id=$2 and p.version=$3`,[track,action.subjectId,action.version]);
    if(!q.rows[0])throw new FullMockSessionError(404,provisional?"Sujet provisoire introuvable dans ta voie.":"Sujet publié introuvable dans ta voie.");
    const d=validateFullMockDraft(json<FullMockDraft>(q.rows[0].content)),part=d.parts.find(p=>p.id===action.partId);
    if(!part)throw new FullMockSessionError(404,"Épreuve introuvable.");
    const inserted=await c.query(`insert into ${tableName}(id,candidate_id,preparation_id,track_id,subject_id,version,subject_title,part_id,part_snapshot)
     values($4::uuid,$1::uuid,$2::uuid,$3,$5,$6,$7,$8,$9::jsonb) returning ${fields}`,[...scope,randomUUID(),d.id,d.version,d.title,part.id,JSON.stringify(part)]);
    active=mapSession(inserted.rows[0]);
   }else if(action?.action==="answer"){
    if(active?.id===action.sessionId){
     const answers=setMockAnswer(active.part,active.answers,action.questionId,action.selectedOptionIds);
     const updated=await c.query(`update ${tableName} set answers=$5::jsonb where ${scopePredicate} and status='in-progress'
       and statement_timestamp()<started_at+interval '60 minutes' returning ${fields}`,[...scope,active.id,JSON.stringify(answers)]);
     if(updated.rows[0])active=mapSession(updated.rows[0]);else {closed=await close(c,scope,active,true,tableName);active=null;}
    }else if(closed?.id!==action.sessionId){
     // A late answer may read its own closed result, but never changes it or any other active session.
     const previous=await c.query(`select ${fields} ${table} and id=$4::uuid and status in ('submitted','expired')`,[...scope,action.sessionId]);
     if(!previous.rows[0])throw new FullMockSessionError(404,"Épreuve introuvable.");
     closed=mapSession(previous.rows[0]);
    }
   }else if(action?.action==="submit"||action?.action==="result"){
    if(action.action==="submit"&&active?.id===action.sessionId){closed=await close(c,scope,active,false,tableName);active=null;}
    else if(closed?.id!==action.sessionId){
     const previous=await c.query(`select ${fields} ${table} and id=$4::uuid and status in ('submitted','expired')`,[...scope,action.sessionId]);
     if(!previous.rows[0])throw new FullMockSessionError(404,"Résultat introuvable.");
     closed=mapSession(previous.rows[0]);
    }
   }
   const catalog=await c.query(`select p.subject_id,p.version,d.content->>'title' as title,
    (select jsonb_agg(jsonb_build_object('id',part->>'id','title',part->>'title','durationMinutes',part->'durationMinutes','questionCount',jsonb_array_length(part->'questions')) order by ord)
      from jsonb_array_elements(d.content->'parts') with ordinality as x(part,ord)) as parts
    ${catalogQuery} order by p.published_at desc,p.subject_id limit 50`,[track]);
   const subjects=catalog.rows.map(r=>cardRow(r,track));
   const history=await c.query(`select id,subject_id,version,subject_title,part_id,status,started_at,finished_at,
    result_snapshot->>'points' as points,result_snapshot->>'total' as total,result_snapshot->>'percentage' as percentage
    ${table} and status in ('submitted','expired') order by started_at desc,id desc limit 20`,scope);
   const recent=history.rows.map(summaryRow);
   if(!active&&!closed&&recent[0]){
    const previous=await c.query(`select ${fields} ${table} and id=$4::uuid and status in ('submitted','expired')`,[...scope,recent[0].id]);
    if(previous.rows[0])closed=mapSession(previous.rows[0]);
   }
   const references=!active&&closed&&closed.result?await c.query(`select d.content->'sources' as sources ${sourceQuery}`,[track,closed.subjectId,closed.version]):null;
   const clock=await c.query("select clock_timestamp() as server_time");const now=iso(clock.rows[0].server_time);
   await c.query("commit");
   // While a timer is active, avoid surfacing any previous correction in the same workspace.
   return {preparationId,track:track as ExamTrack,...(provisional?{provisional:true as const}:{}),subjects,current:active?projectFullMockSession(active,now):null,recent,result:!active&&closed&&closed.result?{session:summarizeFullMock(closed),correction:closed.result,sources:candidateSources(references?.rows[0]?.sources)}:null};
  }catch(e){try{await c.query("rollback")}catch{/* original error */}throw e;}finally{c.release();}
 }};
}
