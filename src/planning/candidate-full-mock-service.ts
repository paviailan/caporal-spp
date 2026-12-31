import {createServerAuthContext,isAuthenticatedUserId,type ServerAuthProvider} from "./server-auth";
import {FullMockSessionError,normalizeMockChoices} from "./full-mock-session";
import {isFullMockPartId} from "./full-mock-format";
import type {FullMockAction,createNeonCandidateFullMockRepository} from "../auth/neon-candidate-full-mock-repository";
type Repo=Pick<ReturnType<typeof createNeonCandidateFullMockRepository>,"workspace">;
export function parseFullMockAction(raw:unknown):FullMockAction{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new FullMockSessionError(400,"Requête invalide.");
 const b=raw as Record<string,unknown>,exact=(k:string[])=>Object.keys(b).length===k.length&&k.every(x=>Object.hasOwn(b,x));
 if(!isAuthenticatedUserId(b.preparationId))throw new FullMockSessionError(400,"Préparation invalide.");
 if(b.action==="start"&&exact(["action","preparationId","subjectId","version","partId"])&&typeof b.subjectId==="string"&&/^[a-z0-9-]{1,100}$/.test(b.subjectId)&&typeof b.version==="number"&&Number.isInteger(b.version)&&b.version>0&&b.version<=2147483647&&isFullMockPartId(b.partId))
  return {action:b.action,preparationId:b.preparationId,subjectId:b.subjectId,version:b.version,partId:b.partId};
 if(b.action==="answer"&&exact(["action","preparationId","sessionId","questionId","selectedOptionIds"])&&isAuthenticatedUserId(b.sessionId)&&typeof b.questionId==="string"&&/^[RMS][0-9]{2}$/.test(b.questionId))
  return {action:b.action,preparationId:b.preparationId,sessionId:b.sessionId,questionId:b.questionId,selectedOptionIds:normalizeMockChoices(b.selectedOptionIds)};
 if((b.action==="submit"||b.action==="result")&&exact(["action","preparationId","sessionId"])&&isAuthenticatedUserId(b.sessionId))
  return {action:b.action,preparationId:b.preparationId,sessionId:b.sessionId};
 throw new FullMockSessionError(400,"Action ou champs non autorisés.");
}
export function createCandidateFullMockService(input:{authenticator:ServerAuthProvider;repository:Repo}){
 async function handle(action?:{body:unknown}){
  try{
   const auth=await createServerAuthContext(input.authenticator);
   if(!auth)return {status:401,body:{error:{message:"Connecte-toi pour accéder aux sujets blancs."}}};
   return {status:200,body:{data:await input.repository.workspace(auth.userId,action?parseFullMockAction(action.body):undefined)}};
  }catch(e){return {status:e instanceof FullMockSessionError?e.status:500,body:{error:{message:e instanceof FullMockSessionError?e.message:"Sujets blancs momentanément indisponibles. Réessaie."}}}}
 }
 return {getWorkspace:()=>handle(),performAction:(body:unknown)=>handle({body})};
}
