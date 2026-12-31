import { privateJson } from "@/auth/private-response";
import {getRequestServices} from "@/auth/request-runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const respond=(result:{status:number;body:unknown})=>privateJson(result.body,{status:result.status});
export async function GET(request:Request){
 const {candidateFullMockService}=await getRequestServices(request,"full-mock");
 return respond(await candidateFullMockService.getWorkspace());
}
export async function POST(request:Request){
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return respond({status:415,body:{error:{message:"Format JSON requis."}}});
 let body:unknown;
 try{const raw=await request.text();if(raw.length>4000)return respond({status:413,body:{error:{message:"Requête trop volumineuse."}}});body=JSON.parse(raw)}catch{return respond({status:400,body:{error:{message:"Requête JSON invalide."}}})}
 const {candidateFullMockService}=await getRequestServices(request,"full-mock");
 return respond(await candidateFullMockService.performAction(body));
}
