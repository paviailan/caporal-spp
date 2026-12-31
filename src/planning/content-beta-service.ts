import {createServerAuthContext,type ServerAuthProvider} from "./server-auth";
import {BetaError,parseBetaAnswer,parseBetaKey} from "./content-beta";
import type {createNeonContentBetaRepository} from "../auth/neon-content-beta-repository";
export function createContentBetaService(input:{authenticator:ServerAuthProvider;repository:ReturnType<typeof createNeonContentBetaRepository>}){
 async function handle(work:(actor:string)=>Promise<unknown>){try{const auth=await createServerAuthContext(input.authenticator);if(!auth)throw new BetaError(401,"Connecte-toi pour accéder aux contenus provisoires.");return {status:200,body:{data:await work(auth.userId)}};}catch(e){return {status:e instanceof BetaError?e.status:500,body:{error:{message:e instanceof BetaError?e.message:"Contenus provisoires momentanément indisponibles. Réessaie."}}}}}
 return {read:(q:URLSearchParams)=>handle(actor=>{const key=parseBetaKey(q);return key?input.repository.detail(actor,key):input.repository.workspace(actor)}),answer:(raw:unknown)=>handle(actor=>{const a=parseBetaAnswer(raw);return input.repository.answer(actor,a.id,a.version,a.selectedOptionId)})};
}
