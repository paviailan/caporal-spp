import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { NeonCandidatePool,NeonCandidateClient } from "./neon-candidate-practice-repository";
import { getOfficialOralExamFormat } from "../planning/official-exam-policy";
import { createOralSession,endOralPresentation,expireOralSession,oralTopics,oralView,submitOralSession,validateOralAssessment,type OralAssessment,type OralSession,type OralTopic,type OralTopicId,type OralWorkspace } from "../planning/oral-practice";
import type { ExamTrack } from "../planning/types";
export class OralPracticeError extends Error {constructor(public status:400|404|409,message:string){super(message)}}
export type OralAction={action:"start";topicId:OralTopicId}|{action:"end-presentation"|"submit";sessionId:string}|{action:"assess";sessionId:string;assessment:OralAssessment};
type Row=Record<string,unknown>;
function json<T>(x:unknown):T{return (typeof x==="string"?JSON.parse(x):x) as T}
function date(x:unknown):string{return new Date(x as string|Date).toISOString()}
function optionalDate(x:unknown):string|null{return x==null?null:date(x)}
function track(x:unknown):ExamTrack{if(x!=="external-classic"&&x!=="external-spv")throw new Error("Invalid track");return x}
function status(x:unknown):OralSession["status"]{if(x!=="in-progress"&&x!=="submitted"&&x!=="expired")throw new Error("Invalid status");return x}
function rowSession(r:Row):OralSession{return {id:String(r.id),track:track(r.track_id),topic:json<OralTopic>(r.topic_snapshot),guideVersion:String(r.guide_version),
  startedAt:date(r.started_at),presentationFinishedAt:optionalDate(r.presentation_finished_at),finishedAt:optionalDate(r.finished_at),status:status(r.status),
  assessment:r.self_assessment==null?null:validateOralAssessment(json(r.self_assessment)),assessedAt:optionalDate(r.assessed_at)}}
async function now(c:NeonCandidateClient){return date((await c.query("select clock_timestamp() as server_time")).rows[0].server_time)}
async function persist(c:NeonCandidateClient,scope:unknown[],s:OralSession){
  const r=await c.query(`update app_private.candidate_oral_practice set status=$5,presentation_finished_at=$6::timestamptz,finished_at=$7::timestamptz,self_assessment=$8::jsonb,assessed_at=$9::timestamptz
    where candidate_id=$1::uuid and preparation_id=$2::uuid and track_id=$3 and id=$4::uuid returning id`,
    [...scope,s.id,s.status,s.presentationFinishedAt,s.finishedAt,s.assessment?JSON.stringify(s.assessment):null,s.assessedAt]);
  if(!r.rows[0])throw new Error("Lost oral scope");
}
export function createNeonCandidateOralPracticeRepository(pool:NeonCandidatePool){
  return {async workspace(candidateId:string,action?:OralAction):Promise<OralWorkspace>{
    const c=await pool.connect();
    try{
      await c.query("begin");
      const owner=await c.query('select id from auth."user" where id=$1::uuid for update',[candidateId]);
      if(!owner.rows[0])throw new OralPracticeError(404,"Compte introuvable.");
      const p=await c.query("select id,track from app_private.candidate_preparations where candidate_id=$1::uuid and status='active' for share",[candidateId]);
      if(!p.rows[0])throw new OralPracticeError(409,"Configure d'abord ta préparation.");
      const t=track(p.rows[0].track), scope=[candidateId,p.rows[0].id,t];
      const latest=await c.query(`select id,track_id,topic_snapshot,guide_version,started_at,presentation_finished_at,finished_at,status,self_assessment,assessed_at
        from app_private.candidate_oral_practice where candidate_id=$1::uuid and preparation_id=$2::uuid and track_id=$3
        order by (status='in-progress') desc,started_at desc,id desc limit 1 for update`,scope);
      let session=latest.rows[0]?rowSession(latest.rows[0]):null;
      let serverTime=await now(c);
      if(action&&action.action!=="start"&&session?.id!==action.sessionId)throw new OralPracticeError(404,"Séance introuvable dans ta préparation active.");
      if(session){
        const effective=expireOralSession(session,serverTime);
        if(effective!==session){session=effective;await persist(c,scope,session)}
      }
      if(action?.action==="start"&&session?.status!=="in-progress"){
        serverTime=await now(c);
        session=createOralSession(randomUUID(),t,action.topicId,serverTime);
        await c.query(`insert into app_private.candidate_oral_practice
          (id,candidate_id,preparation_id,track_id,status,guide_version,topic_snapshot,started_at)
          values ($4::uuid,$1::uuid,$2::uuid,$3,'in-progress',$5,$6::jsonb,$7::timestamptz)`,
          [...scope,session.id,session.guideVersion,JSON.stringify(session.topic),session.startedAt]);
      }else if(session&&action?.action==="end-presentation"){
        const next=endOralPresentation(session,serverTime);
        if(next!==session){session=next;await persist(c,scope,session)}
      }else if(session&&action?.action==="submit"&&session.status==="in-progress"){
        session=submitOralSession(session,serverTime);await persist(c,scope,session);
      }else if(session&&action?.action==="assess"){
        if(session.status==="in-progress")throw new OralPracticeError(409,"Termine la simulation avant de t'auto-évaluer.");
        if(session.assessment&&!isDeepStrictEqual(session.assessment,action.assessment))throw new OralPracticeError(409,"Cette auto-évaluation a déjà été enregistrée.");
        if(!session.assessment){session={...session,assessment:action.assessment,assessedAt:serverTime};await persist(c,scope,session)}
      }
      const history=await c.query(`select id,topic_snapshot->>'title' as topic_title,started_at,finished_at,status,self_assessment
        from app_private.candidate_oral_practice where candidate_id=$1::uuid and preparation_id=$2::uuid and track_id=$3
        and status in ('submitted','expired') order by started_at desc,id desc limit 10`,scope);
      const recent:OralWorkspace["recent"]=history.rows.map(r=>({id:String(r.id),topicTitle:String(r.topic_title),startedAt:date(r.started_at),finishedAt:optionalDate(r.finished_at),status:status(r.status),
        assessment:r.self_assessment==null?null:validateOralAssessment(json(r.self_assessment))}));
      await c.query("commit");
      return {track:t,format:getOfficialOralExamFormat(t),topics:oralTopics(t),current:session?oralView(session,serverTime):null,recent};
    }catch(error){try{await c.query("rollback")}catch{/* original error */}throw error}finally{c.release()}
  }};
}
