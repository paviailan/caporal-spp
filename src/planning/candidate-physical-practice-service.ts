import {createServerAuthContext,isAuthenticatedUserId,type ServerAuthProvider} from "./server-auth";
import {validatePhysicalMeasure} from "./physical-practice";
import {PhysicalPracticeError,type PhysicalAction,type createNeonCandidatePhysicalPracticeRepository} from "../auth/neon-candidate-physical-practice-repository";
type Repo=Pick<ReturnType<typeof createNeonCandidatePhysicalPracticeRepository>,"workspace">;
export function parsePhysicalAction(body:unknown):PhysicalAction{
  if(!body||typeof body!=="object"||Array.isArray(body))throw new PhysicalPracticeError(400,"Requête invalide.");
  const b=body as Record<string,unknown>,exact=(k:string[])=>Object.keys(b).length===k.length&&k.every(x=>Object.hasOwn(b,x));
  if(!isAuthenticatedUserId(b.preparationId))throw new PhysicalPracticeError(400,"Préparation invalide.");
  if(b.action==="set-enabled"&&exact(["action","preparationId","expectedVersion","enabled"])&&typeof b.enabled==="boolean"
    &&typeof b.expectedVersion==="number"&&Number.isSafeInteger(b.expectedVersion)&&b.expectedVersion>=1)
    return {action:b.action,preparationId:b.preparationId,expectedVersion:b.expectedVersion,enabled:b.enabled};
  if(b.action==="record"&&exact(["action","preparationId","measure"])){
    try{return {action:b.action,preparationId:b.preparationId,measure:validatePhysicalMeasure(b.measure)}}catch(e){throw new PhysicalPracticeError(400,e instanceof Error?e.message:"Mesure invalide.")}
  }
  throw new PhysicalPracticeError(400,"Action ou champs non autorisés.");
}
export function createCandidatePhysicalPracticeService(input:{authenticator:ServerAuthProvider;repository:Repo}){
  async function handle(action?:{body:unknown}){
    try{
      const auth=await createServerAuthContext(input.authenticator);
      if(!auth)return {status:401,body:{error:{message:"Connecte-toi pour accéder au suivi physique."}}};
      const data=await input.repository.workspace(auth.userId,action?parsePhysicalAction(action.body):undefined);
      return {status:200,body:{data}};
    }catch(e){return {status:e instanceof PhysicalPracticeError?e.status:500,body:{error:{message:e instanceof PhysicalPracticeError?e.message:"Suivi physique momentanément indisponible. Réessaie."}}}}
  }
  return {getWorkspace:()=>handle(),performAction:(body:unknown)=>handle({body})};
}
