import {createServerAuthContext,isAuthenticatedUserId,type ServerAuthProvider} from "./server-auth";
import {AnnalePracticeError,type AnnaleAction,type createNeonCandidateAnnaleRepository} from "../auth/neon-candidate-annale-repository";
type Repo=Pick<ReturnType<typeof createNeonCandidateAnnaleRepository>,"workspace">;
export function parseAnnaleAction(body:unknown):AnnaleAction{
 if(!body||typeof body!=="object"||Array.isArray(body))throw new AnnalePracticeError(400,"Requête invalide.");
 const b=body as Record<string,unknown>,exact=(k:string[])=>Object.keys(b).length===k.length&&k.every(x=>Object.hasOwn(b,x));
 if(!isAuthenticatedUserId(b.preparationId))throw new AnnalePracticeError(400,"Préparation invalide.");
 if(b.action==="start"&&exact(["action","preparationId","resourceId"])&&typeof b.resourceId==="string"&&/^[a-z0-9-]{1,100}$/.test(b.resourceId))
  return {action:b.action,preparationId:b.preparationId,resourceId:b.resourceId};
 if(b.action==="submit"&&exact(["action","preparationId","sessionId"])&&isAuthenticatedUserId(b.sessionId))return {action:b.action,preparationId:b.preparationId,sessionId:b.sessionId};
 throw new AnnalePracticeError(400,"Action ou champs non autorisés.");
}
export function createCandidateAnnaleService(input:{authenticator:ServerAuthProvider;repository:Repo}){
 async function handle(action?:{body:unknown}){
  try{
   const auth=await createServerAuthContext(input.authenticator);
   if(!auth)return {status:401,body:{error:{message:"Connecte-toi pour accéder aux annales."}}};
   return {status:200,body:{data:await input.repository.workspace(auth.userId,action?parseAnnaleAction(action.body):undefined)}};
  }catch(e){return {status:e instanceof AnnalePracticeError?e.status:500,body:{error:{message:e instanceof AnnalePracticeError?e.message:"Annales momentanément indisponibles. Réessaie."}}}}
 }
 return {getWorkspace:()=>handle(),performAction:(body:unknown)=>handle({body})};
}
