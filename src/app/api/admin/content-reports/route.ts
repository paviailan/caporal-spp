import { privateJson } from "@/auth/private-response";
import {getFeedbackAdminService} from "@/auth/feedback-admin-runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
function unavailable(){return privateJson({error:{message:"Le traitement éditorial n’est pas encore disponible."}},{status:503})}
export async function GET(request:Request){try{const service=await getFeedbackAdminService(request);const r=await service.queue(new URL(request.url).searchParams);return privateJson(r.body,{status:r.status})}catch{return unavailable()}}
export async function POST(request:Request){
 if(request.headers.get("origin")!==new URL(request.url).origin)return privateJson({error:{message:"Origine de la requête non autorisée."}},{status:403});
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return privateJson({error:{message:"Format JSON requis."}},{status:415});
 let b:unknown;try{const raw=await request.text();if(raw.length>10000)return privateJson({error:{message:"Réponse trop volumineuse."}},{status:413});b=JSON.parse(raw)}catch{return privateJson({error:{message:"Requête invalide."}},{status:400})}
 try{const service=await getFeedbackAdminService(request);const r=await service.resolve(b);return privateJson(r.body,{status:r.status})}catch{return unavailable()}
}
