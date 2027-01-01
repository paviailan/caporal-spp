import {ContentReportError} from "../planning/content-report";
import type {FeedbackAdminRepository,FeedbackAdminRow} from "../planning/feedback-admin";
import type {NeonCandidatePool} from "./neon-candidate-practice-repository";
type Row=Record<string,unknown>;
function iso(v:unknown){return new Date(v as string|Date).toISOString()}
function failure(e:unknown):never{
 const code=e&&typeof e==="object"&&"code" in e?String(e.code):"";
 if(code==="28000")throw new ContentReportError(401,"Connecte-toi pour accéder aux signalements.");
 if(code==="42501")throw new ContentReportError(403,"Cette action est réservée à l’équipe éditoriale.");
 if(code==="22023")throw new ContentReportError(400,"Vérifie les champs du traitement.");
 if(code==="P0002")throw new ContentReportError(404,"Signalement introuvable.");
 if(code==="23505")throw new ContentReportError(409,"Ce signalement a déjà été traité.");
 throw new Error("Feedback moderation unavailable");
}
function map(r:Row):FeedbackAdminRow{
 if(r.source!=="classic"&&r.source!=="content")throw Error("Invalid feedback source");
 return {source:r.source,id:String(r.id),kind:r.kind as FeedbackAdminRow["kind"],track:String(r.track_id),targetKey:String(r.target_key),versionRef:String(r.version_ref),itemKey:String(r.item_key),title:String(r.title),category:String(r.category),description:String(r.description),suggestedAnswer:r.suggested_answer==null?null:String(r.suggested_answer),createdAt:iso(r.created_at),resolution:r.resolution==null?null:String(r.resolution),resolvedAt:r.resolved_at==null?null:iso(r.resolved_at),canResolve:r.can_resolve===true};
}
/** The dedicated database credential can only execute these two fixed functions. */
export function createNeonFeedbackAdminRepository(pool:NeonCandidatePool):FeedbackAdminRepository{
 async function query(text:string,values:unknown[]){const c=await pool.connect();try{return (await c.query(text,values)).rows;}catch(e){return failure(e)}finally{c.release()}}
 return {
  async queue(token,filter,offset){const rows=await query("select * from app_private.feedback_admin_queue($1::text,$2::text,$3::integer)",[token,filter,offset]);return {entries:rows.slice(0,50).map(map),nextOffset:rows.length>50&&offset+50<=5000?offset+50:null}},
  async resolve(token,source,reportId,resolution){const rows=await query("select id,duplicate from app_private.feedback_admin_resolve($1::text,$2::text,$3::uuid,$4::text)",[token,source,reportId,resolution]);if(rows.length!==1||rows[0].id!==reportId)throw Error("Invalid resolution result");return {id:String(rows[0].id),duplicate:rows[0].duplicate===true}}
 };
}
