import {createServerAuthContext,isAuthenticatedUserId,type ServerAuthProvider} from "./server-auth";
import {LessonError,type LessonMutation,type createNeonLessonRepository} from "../auth/neon-lesson-repository";
import type {ExamTrack} from "./types";
type Repo=ReturnType<typeof createNeonLessonRepository>;
function chapter(v:string|null):string|undefined{
 if(v===null)return undefined;if(!/^[A-Z0-9-]{1,80}$/.test(v))throw new LessonError(400,"Chapitre invalide.");return v;
}
function track(v:unknown):ExamTrack{if(v!=="external-classic"&&v!=="external-spv")throw new LessonError(400,"Voie invalide.");return v;}
export function parseLessonMutation(body:unknown):LessonMutation{
 if(!body||typeof body!=="object"||Array.isArray(body))throw new LessonError(400,"Requête invalide.");
 const b=body as Record<string,unknown>,exact=(k:string[])=>Object.keys(b).length===k.length&&k.every(x=>Object.hasOwn(b,x));
 if(!isAuthenticatedUserId(b.id)||typeof b.chapterId!=="string")throw new LessonError(400,"Version ou chapitre invalide.");
 const t=track(b.track),ch=chapter(b.chapterId)!;
 if(b.action==="publish"&&exact(["action","id","track","chapterId"]))return {action:b.action,id:b.id,track:t,chapterId:ch};
 if(b.action==="review"&&exact(["action","id","track","chapterId","stage","decision","comment"])&&(b.stage==="source"||b.stage==="pedagogical"||b.stage==="expert")&&(b.decision==="approved"||b.decision==="rejected")&&(b.comment===null||typeof b.comment==="string"&&b.comment.length<=2000)){
   const comment=typeof b.comment==="string"?b.comment.trim()||null:null;
   if(b.decision==="rejected"&&!comment)throw new LessonError(400,"Un refus doit être motivé.");
   return {action:b.action,id:b.id,track:t,chapterId:ch,stage:b.stage,decision:b.decision,comment};
 }
 throw new LessonError(400,"Action ou champs non autorisés.");
}
function validateQuery(q:URLSearchParams,keys:string[]){const fields=[...q.keys()];if(new Set(fields).size!==fields.length||fields.some(k=>!keys.includes(k)))throw new LessonError(400,"Paramètres invalides.");}
export function createCandidateLessonService(input:{authenticator:ServerAuthProvider;repository:Repo}){
 async function handle(operation:(id:string)=>Promise<unknown>){
   try{const a=await createServerAuthContext(input.authenticator);if(!a)return {status:401,body:{error:{message:"Connecte-toi pour accéder aux fiches."}}};
    return {status:200,body:{data:await operation(a.userId)}};
   }catch(e){return {status:e instanceof LessonError?e.status:500,body:{error:{message:e instanceof LessonError?e.message:"Bibliothèque momentanément indisponible. Réessaie."}}}}
 }
 return {
  candidate:(q:URLSearchParams)=>handle(id=>{validateQuery(q,["chapter"]);return input.repository.candidateWorkspace(id,chapter(q.get("chapter")))}),
  admin:(q:URLSearchParams)=>handle(id=>{validateQuery(q,["track","chapter"]);return input.repository.adminWorkspace(id,track(q.get("track")??"external-classic"),chapter(q.get("chapter")))}),
  mutate:(body:unknown)=>handle(id=>input.repository.mutate(id,parseLessonMutation(body)))
 };
}
