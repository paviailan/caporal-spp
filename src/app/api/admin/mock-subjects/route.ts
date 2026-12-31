import { privateJson } from "@/auth/private-response";
import {getRequestServices} from "@/auth/request-runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const {editorialAdminService}=await getRequestServices(request,"admin");
 const result=await editorialAdminService.readMockSubjectDrafts();
 return privateJson(result.body,{status:result.status});
}

export async function POST(request:Request){
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")
  return privateJson({error:{message:"Format JSON requis."}},{status:415});
 let body:unknown;
 try{const raw=await request.text();if(raw.length>250000)return privateJson({error:{message:"Sujet trop volumineux."}},{status:413});body=JSON.parse(raw)}catch{return privateJson({error:{message:"Requête JSON invalide."}},{status:400})}
 const {editorialAdminService}=await getRequestServices(request,"admin");
 const action=body!==null&&typeof body==="object"&&!Array.isArray(body)&&Object.hasOwn(body,"action")?(body as {action:unknown}).action:null;
 const result=action==="create-version"?await editorialAdminService.reviseMockSubjectDraft(body):action==="publish"||action==="withdraw"?await editorialAdminService.publishMockSubjectDraft(body):await editorialAdminService.reviewMockSubjectDraft(body);
 return privateJson(result.body,{status:result.status});
}
