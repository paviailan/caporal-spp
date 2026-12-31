import {randomUUID} from "node:crypto";
import type {NeonCandidatePool,NeonCandidateClient} from "./neon-candidate-practice-repository";
import {ANNALE_CATALOGUE_VERSION,ANNALE_MINUTES,ANNALE_CALCULATOR_LABELS,annalePartAllowed,annalePracticeView,closeAnnalePractice,findOfficialAnnale,getOfficialAnnaleCatalogue,type AnnaleResource,type AnnalePracticeSession,type AnnaleWorkspace} from "../planning/official-annales";
import type {ExamTrack} from "../planning/types";

export class AnnalePracticeError extends Error{constructor(public status:400|404|409,message:string){super(message)}}
export type AnnaleAction={action:"start";preparationId:string;resourceId:string}|{action:"submit";preparationId:string;sessionId:string};
type Row=Record<string,unknown>;
function mapSession(r:Row,track:ExamTrack):AnnalePracticeSession{
 const v=typeof r.resource_snapshot==="string"?JSON.parse(r.resource_snapshot):r.resource_snapshot;
 if(!v||typeof v!=="object"||v.id!==r.resource_id||!annalePartAllowed(track,v.part)||v.durationMinutes!==ANNALE_MINUTES||
   typeof v.setId!=="string"||typeof v.organizer!=="string"||typeof v.year!=="number"||typeof v.title!=="string"||typeof v.verifiedAt!=="string"||typeof v.url!=="string"||typeof v.calculator!=="string"||!Object.hasOwn(ANNALE_CALCULATOR_LABELS,v.calculator))throw new Error("Invalid annale snapshot");
 const link=new URL(v.url);
 if(link.protocol!=="https:"||!["www.cdg-aura.fr"].includes(link.hostname)||link.username||link.password)throw new Error("Invalid annale source");
 const resource:AnnaleResource={id:v.id,setId:v.setId,organizer:v.organizer,year:v.year,part:v.part,title:v.title,url:v.url,durationMinutes:60,verifiedAt:v.verifiedAt,calculator:v.calculator};
 const status=r.status;if(status!=="in-progress"&&status!=="submitted"&&status!=="expired")throw new Error("Invalid annale status");
 return {id:String(r.id),resource,catalogueVersion:String(r.catalogue_version),startedAt:new Date(r.started_at as string|Date).toISOString(),finishedAt:r.finished_at?new Date(r.finished_at as string|Date).toISOString():null,status};
}
const fields="id,resource_id,catalogue_version,resource_snapshot,status,started_at,finished_at";
const table="from app_private.candidate_annale_practice where candidate_id=$1::uuid and preparation_id=$2::uuid and track_id=$3";
async function persistClose(c:NeonCandidateClient,scope:unknown[],s:AnnalePracticeSession){
 // PostgreSQL retains microseconds that JavaScript Date truncates; compute the exact deadline in SQL.
 const changed=await c.query(`update app_private.candidate_annale_practice set status=$5,finished_at=case when $5='expired' then started_at+interval '60 minutes' else greatest(started_at,$6::timestamptz) end where candidate_id=$1::uuid and preparation_id=$2::uuid and track_id=$3 and id=$4::uuid and status='in-progress' returning id`,[...scope,s.id,s.status,s.finishedAt]);
 if(!changed.rows[0])throw new AnnalePracticeError(409,"Ce chronomètre a changé. Actualise.");
}
export function createNeonCandidateAnnaleRepository(pool:NeonCandidatePool){
 return {async workspace(candidateId:string,action?:AnnaleAction):Promise<AnnaleWorkspace>{
  const c=await pool.connect();
  try{
   await c.query("begin");
   const owner=await c.query('select id from auth."user" where id=$1::uuid for update',[candidateId]);
   if(!owner.rows[0])throw new AnnalePracticeError(404,"Compte introuvable.");
   const p=await c.query("select id,track from app_private.candidate_preparations where candidate_id=$1::uuid and status='active' for share",[candidateId]);
   const prep=p.rows[0];if(!prep)throw new AnnalePracticeError(409,"Configure d'abord ta préparation.");
   const preparationId=String(prep.id),track=prep.track;
   if(track!=="external-classic"&&track!=="external-spv")throw new Error("Invalid track");
   const scope=[candidateId,preparationId,track];
   if(action&&action.preparationId!==preparationId)throw new AnnalePracticeError(404,"Préparation introuvable.");
   const now=new Date((await c.query("select clock_timestamp() as server_time")).rows[0].server_time as string|Date).toISOString();
   const r=await c.query(`select ${fields} ${table} and status='in-progress' for update`,scope);
   let active=r.rows[0]?mapSession(r.rows[0],track):null;
   if(active){
    const closed=closeAnnalePractice(active,now);
    if(closed!==active){await persistClose(c,scope,closed);active=null;}
   }
   if(action?.action==="start"){
    const resource=findOfficialAnnale(track,action.resourceId);
    if(!resource)throw new AnnalePracticeError(404,"Sujet introuvable dans ta voie.");
    if(active)throw new AnnalePracticeError(409,"Un chronomètre d'annale est déjà actif. Termine-le d'abord.");
    active={id:randomUUID(),resource,catalogueVersion:ANNALE_CATALOGUE_VERSION,startedAt:now,finishedAt:null,status:"in-progress"};
    await c.query(`insert into app_private.candidate_annale_practice(id,candidate_id,preparation_id,track_id,resource_id,catalogue_version,resource_snapshot,status,started_at) values($4::uuid,$1::uuid,$2::uuid,$3,$5,$6,$7::jsonb,'in-progress',$8::timestamptz)`,[...scope,active.id,resource.id,active.catalogueVersion,JSON.stringify(resource),now]);
   }else if(action?.action==="submit"){
    if(active?.id===action.sessionId){const closed=closeAnnalePractice(active,now,true);await persistClose(c,scope,closed);active=null;}
    else{
     // Idempotent retry for a closed timer in the same scope; never closes another timer.
     const previous=await c.query(`select id ${table} and id=$4::uuid and status in ('submitted','expired')`,[...scope,action.sessionId]);
     if(!previous.rows[0])throw new AnnalePracticeError(404,"Chronomètre introuvable.");
    }
   }
   const history=await c.query(`select ${fields} ${table} and status in ('submitted','expired') order by started_at desc,id desc limit 30`,scope);
   await c.query("commit");
   return {preparationId,catalogue:getOfficialAnnaleCatalogue(track),current:active?annalePracticeView(active,now):null,recent:history.rows.map(row=>mapSession(row,track))};
  }catch(e){try{await c.query("rollback")}catch{/* original error */}throw e;}finally{c.release();}
 }};
}
