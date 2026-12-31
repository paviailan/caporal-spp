import {isDeepStrictEqual} from "node:util";
import type {NeonCandidateClient,NeonCandidatePool} from "./neon-candidate-practice-repository";
import {authorizeEditorialAction,type EditorialAction,type EditorialRole} from "../planning/editorial-authorization";
import {findLessonChapter,lessonCoverage,lessonCanPublish,requiredLessonStages,validateLessonDraft,validateLessonAuthorDates,type LessonContent,type LessonAdminWorkspace,type LessonCandidateWorkspace,type LessonDraft,type LessonEditorial,type LessonReview,type LessonStage,type LessonStatus} from "../planning/lessons";
import type {ExamTrack} from "../planning/types";

export class LessonError extends Error{constructor(public status:400|403|404|409,message:string){super(message)}}
export type LessonMutation={action:"review";id:string;track:ExamTrack;chapterId:string;stage:LessonStage;decision:"approved"|"rejected";comment:string|null}
 |{action:"publish";id:string;track:ExamTrack;chapterId:string}
 |{action:"create-version";track:ExamTrack;domainId:string;chapterId:string;expectedBaseId:string|null;content:LessonContent};
type Row=Record<string,unknown>;
function json<T>(v:unknown):T{return (typeof v==="string"?JSON.parse(v):v) as T}
function date(v:unknown){return new Date(v as string|Date).toISOString()}
function parseTrack(v:unknown):ExamTrack{if(v!=="external-classic"&&v!=="external-spv")throw new Error("Invalid track");return v}
function draft(r:Row):LessonDraft{return validateLessonDraft({track:parseTrack(r.track_id),domainId:r.domain_id,chapterId:r.chapter_id,version:Number(r.version),content:json(r.content)})}
function status(v:unknown):LessonStatus{if(v!=="draft"&&v!=="published"&&v!=="archived")throw new Error("Invalid lesson status");return v}
const detailFields="id,track_id,domain_id,chapter_id,version,content,status,created_by,published_at";
async function withTransaction<T>(pool:NeonCandidatePool,work:(c:NeonCandidateClient)=>Promise<T>):Promise<T>{
 const c=await pool.connect();try{await c.query("begin");const result=await work(c);await c.query("commit");return result}
 catch(e){try{await c.query("rollback")}catch{/* original error */}throw e}finally{c.release()}
}
async function authRole(c:NeonCandidateClient,userId:string,action:EditorialAction):Promise<readonly EditorialRole[]>{
 try{
  return (await authorizeEditorialAction({authenticatedUserId:userId,action,repository:{async getRolesForUser(id){
    const r=await c.query("select role from app_private.user_roles where user_id=$1::uuid and revoked_at is null for share",[id]);return r.rows.map(x=>String(x.role));
  }}})).roles;
 }catch(e){if(e instanceof Error&&/access denied|forbidden|insufficient editorial/i.test(e.message))throw new LessonError(403,"Droits éditoriaux insuffisants.");throw e}
}
function canReview(roles:readonly EditorialRole[],stage:LessonStage){return roles.includes("admin")||(stage==="expert"?roles.includes("expert_validator"):roles.includes("editor"))}
async function reviews(c:NeonCandidateClient,id:string):Promise<LessonReview[]>{
 const r=await c.query("select stage,decision,comment,reviewed_at from app_private.lesson_reviews where lesson_version_id=$1::uuid order by reviewed_at,stage",[id]);
 return r.rows.map(x=>({stage:x.stage as LessonStage,decision:x.decision as LessonReview["decision"],comment:x.comment==null?null:String(x.comment),reviewedAt:date(x.reviewed_at)}));
}
async function editorial(c:NeonCandidateClient,r:Row,userId:string,roles:readonly EditorialRole[],isLatest:boolean):Promise<LessonEditorial>{
 const d=draft(r),sc=findLessonChapter(d.track,d.chapterId)!,expert=sc.domain.requiresExpertValidation,rev=await reviews(c,String(r.id)),s=status(r.status),notAuthor=r.created_by!==userId;
 return {...d,id:String(r.id),status:s,publishedAt:r.published_at?date(r.published_at):null,reviews:rev,requiresExpertValidation:expert,isLatest,
  canReview:s==="draft"&&notAuthor&&isLatest?requiredLessonStages(expert).filter(stage=>canReview(roles,stage)&&!rev.some(x=>x.stage===stage)):[],
  canPublish:isLatest&&notAuthor&&roles.includes("admin")&&lessonCanPublish(s,rev,expert)};
}
export function createNeonLessonRepository(pool:NeonCandidatePool){
 return {
  async candidateWorkspace(userId:string,chapterId?:string):Promise<LessonCandidateWorkspace>{
   return withTransaction(pool,async c=>{
    const owner=await c.query('select id from auth."user" where id=$1::uuid for share',[userId]);if(!owner.rows[0])throw new LessonError(404,"Compte introuvable.");
    const p=await c.query("select id,track from app_private.candidate_preparations where candidate_id=$1::uuid and status='active' for share",[userId]);
    if(!p.rows[0])throw new LessonError(409,"Configure d'abord ta préparation.");
    const t=parseTrack(p.rows[0].track);
    if(chapterId&&!findLessonChapter(t,chapterId))throw new LessonError(404,"Chapitre introuvable dans ta voie.");
    const listing=await c.query("select chapter_id from app_private.lesson_versions where track_id=$1 and status='published'",[t]);
    const chapters=lessonCoverage(t,new Set(listing.rows.map(r=>String(r.chapter_id))));
    let selected:LessonCandidateWorkspace["selected"]=null;
    if(chapterId){
      const r=await c.query("select id,track_id,domain_id,chapter_id,version,content,published_at from app_private.lesson_versions where track_id=$1 and chapter_id=$2 and status='published'",[t,chapterId]);
      const row=r.rows[0];selected={chapterId,lesson:row?{...draft(row),id:String(row.id),publishedAt:date(row.published_at)}:null};
    }
    return {track:t,chapters,selected};
   });
  },
  async adminWorkspace(userId:string,t:ExamTrack,chapterId?:string):Promise<LessonAdminWorkspace>{
   return withTransaction(pool,async c=>{
    const roles=await authRole(c,userId,"lessons.read");
    if(chapterId&&!findLessonChapter(t,chapterId))throw new LessonError(404,"Chapitre introuvable.");
    const r=await c.query("select chapter_id,count(*) filter(where status='draft')::int as drafts,bool_or(status='published') as published from app_private.lesson_versions where track_id=$1 group by chapter_id",[t]);
    const chapters=lessonCoverage(t,new Set(r.rows.filter(x=>x.published===true).map(x=>String(x.chapter_id)))).map(ch=>({...ch,draftCount:Number(r.rows.find(x=>x.chapter_id===ch.chapterId)?.drafts??0)}));
    let selected:LessonAdminWorkspace["selected"]=null;
    if(chapterId){
      const list=await c.query(`select ${detailFields} from app_private.lesson_versions where track_id=$1 and chapter_id=$2 order by version desc limit 20`,[t,chapterId]);
      const versions:LessonEditorial[]=[];for(const [index,row] of list.rows.entries())versions.push(await editorial(c,row,userId,roles,index===0));
      selected={chapterId,versions};
    }
    return {track:t,canAuthor:roles.includes("editor")||roles.includes("admin"),chapters,selected};
   });
  },
  async mutate(userId:string,a:LessonMutation){
   return withTransaction(pool,async c=>{
    await authRole(c,userId,a.action==="create-version"?"lessons.author":a.action==="publish"?"lessons.publish":a.stage==="source"?"lessons.approve-source":a.stage==="pedagogical"?"lessons.approve-pedagogical":"lessons.approve-expert");
    const scope=findLessonChapter(a.track,a.chapterId);
    if(!scope)throw new LessonError(404,"Chapitre introuvable.");
    // Serialize all edits to a chapter before locking its explicit version.
    const chapter=await c.query("select id from app_private.pedagogical_chapters where track_id=$1 and domain_id=$2 and id=$3 for update",[a.track,scope.domain.id,a.chapterId]);
    if(!chapter.rows[0])throw new LessonError(404,"Chapitre introuvable.");
    const latest=await c.query(`select ${detailFields} from app_private.lesson_versions where track_id=$1 and domain_id=$2 and chapter_id=$3 order by version desc limit 1 for update`,[a.track,scope.domain.id,a.chapterId]);
    const base=latest.rows[0];
    if(a.action==="create-version"){
      if(a.domainId!==scope.domain.id)throw new LessonError(400,"Le domaine ne correspond pas au chapitre.");
      if((base?String(base.id):null)!==a.expectedBaseId)throw new LessonError(409,"Une version plus récente existe. Actualise la fiche avant de corriger.");
      const version=base?Number(base.version)+1:1;
      let next:LessonDraft;
      try{
        next=validateLessonDraft({track:a.track,domainId:a.domainId,chapterId:a.chapterId,version,content:a.content});
        const dateRow=(await c.query("select to_char(clock_timestamp() at time zone 'Europe/Paris','YYYY-MM-DD') as today")).rows[0];
        validateLessonAuthorDates(next.content,String(dateRow.today));
      }catch(e){throw new LessonError(400,e instanceof Error?e.message:"Contenu invalide.");}
      if(base&&isDeepStrictEqual(draft(base).content,next.content))throw new LessonError(409,"Modifie au moins un champ pour enregistrer une nouvelle version.");
      const inserted=await c.query(`insert into app_private.lesson_versions(track_id,domain_id,chapter_id,version,content,status,created_by,base_version_id)
        values ($1,$2,$3,$4,$5::jsonb,'draft',$6::uuid,$7::uuid) returning id,version`,
        [a.track,a.domainId,a.chapterId,version,JSON.stringify(next.content),userId,a.expectedBaseId]);
      if(!inserted.rows[0])throw new Error("Lesson draft insert failed");
      return {id:String(inserted.rows[0].id),version:Number(inserted.rows[0].version)};
    }
    // Never review or publish an obsolete draft once a replacement exists.
    if(!base||String(base.id)!==a.id)throw new LessonError(409,"Cette version est historique. Consulte la plus récente.");
    const selected=await c.query(`select ${detailFields} from app_private.lesson_versions where id=$1::uuid and track_id=$2 and domain_id=$3 and chapter_id=$4 for update`,[a.id,a.track,scope.domain.id,a.chapterId]);
    const row=selected.rows[0];if(!row)throw new LessonError(404,"Version de fiche introuvable.");
    if(row.status!=="draft"||row.created_by===userId)throw new LessonError(409,"Cette version ne peut pas être revue ou publiée par ce compte.");
    const d=draft(row),expert=scope.domain.requiresExpertValidation,rev=await reviews(c,a.id);
    if(a.action==="review"){
      if(!requiredLessonStages(expert).includes(a.stage))throw new LessonError(400,"Étape de relecture non applicable.");
      if(rev.some(r=>r.stage===a.stage))throw new LessonError(409,"Cette étape a déjà été enregistrée. Une correction nécessite une nouvelle version.");
      await c.query(`insert into app_private.lesson_reviews(lesson_version_id,stage,decision,reviewer_id,comment) values ($1::uuid,$2,$3,$4::uuid,$5)`,[a.id,a.stage,a.decision,userId,a.comment]);
    }else{
      if(!lessonCanPublish("draft",rev,expert))throw new LessonError(409,"Les validations requises ne sont pas toutes approuvées.");
      const prior=await c.query("select id,version from app_private.lesson_versions where track_id=$1 and domain_id=$2 and chapter_id=$3 and status='published' for update",[a.track,scope.domain.id,a.chapterId]);
      if(prior.rows.some(r=>Number(r.version)>=d.version))throw new LessonError(409,"Une version plus récente est déjà publiée.");
      await c.query("update app_private.lesson_versions set status='archived' where track_id=$1 and domain_id=$2 and chapter_id=$3 and status='published'",[a.track,scope.domain.id,a.chapterId]);
      await c.query("update app_private.lesson_versions set status='published',published_by=$2::uuid,published_at=clock_timestamp() where id=$1::uuid and status='draft'",[a.id,userId]);
    }
    return {id:a.id};
   });
  }
 };
}
