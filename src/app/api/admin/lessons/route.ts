import { privateJson } from "@/auth/private-response";
import {getRequestServices} from "@/auth/request-runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
function respond(result:{status:number;body:unknown}){return privateJson(result.body,{status:result.status})}
export async function GET(request:Request){
 const {candidateLessonService}=await getRequestServices(request,"lessons");
 return respond(await candidateLessonService.admin(new URL(request.url).searchParams));
}
export async function POST(request:Request){
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return respond({status:415,body:{error:{message:"Format JSON requis."}}});
 let body:unknown;try{body=await request.json()}catch{return respond({status:400,body:{error:{message:"Requête JSON invalide."}}})}
 const {candidateLessonService}=await getRequestServices(request,"lessons");return respond(await candidateLessonService.mutate(body));
}
