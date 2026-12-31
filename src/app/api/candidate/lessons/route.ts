import { privateJson } from "@/auth/private-response";
import {getRequestServices} from "@/auth/request-runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const {candidateLessonService}=await getRequestServices(request,"lessons");
 const result=await candidateLessonService.candidate(new URL(request.url).searchParams);
 return privateJson(result.body,{status:result.status});
}
