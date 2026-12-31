import { createServerAuthContext,isAuthenticatedUserId,type ServerAuthProvider } from "./server-auth";
import { validateOralAssessment } from "./oral-practice";
import { OralPracticeError,type OralAction,type createNeonCandidateOralPracticeRepository } from "../auth/neon-candidate-oral-practice-repository";
type Repo=Pick<ReturnType<typeof createNeonCandidateOralPracticeRepository>,"workspace">;
export function parseOralAction(body:unknown):OralAction{
  if(!body||typeof body!=="object"||Array.isArray(body))throw new OralPracticeError(400,"Requête invalide.");
  const b=body as Record<string,unknown>,exact=(k:string[])=>Object.keys(b).length===k.length&&k.every(x=>Object.hasOwn(b,x));
  if(b.action==="start"&&exact(["action","topicId"])&&(b.topicId==="motivation"||b.topicId==="teamwork"||b.topicId==="environment"))return {action:b.action,topicId:b.topicId};
  if((b.action==="end-presentation"||b.action==="submit")&&exact(["action","sessionId"])&&isAuthenticatedUserId(b.sessionId))return {action:b.action,sessionId:b.sessionId};
  if(b.action==="assess"&&exact(["action","sessionId","assessment"])&&isAuthenticatedUserId(b.sessionId)){
    try{return {action:b.action,sessionId:b.sessionId,assessment:validateOralAssessment(b.assessment)}}catch(e){throw new OralPracticeError(400,e instanceof Error?e.message:"Grille invalide.")}
  }
  throw new OralPracticeError(400,"Action ou champs non autorisés.");
}
export function createCandidateOralPracticeService(input:{authenticator:ServerAuthProvider;repository:Repo}){
  async function handle(action?:{body:unknown}){
    try{
      const auth=await createServerAuthContext(input.authenticator);
      if(!auth)return {status:401,body:{error:{message:"Connecte-toi pour préparer ton oral."}}};
      const data=await input.repository.workspace(auth.userId,action?parseOralAction(action.body):undefined);
      return {status:200,body:{data}};
    }catch(e){return {status:e instanceof OralPracticeError?e.status:500,body:{error:{message:e instanceof OralPracticeError?e.message:"Préparation orale momentanément indisponible. Réessaie."}}}}
  }
  return {getWorkspace:()=>handle(),performAction:(body:unknown)=>handle({body})};
}
