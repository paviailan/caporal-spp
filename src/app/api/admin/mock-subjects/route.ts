import {getRequestServices} from "@/auth/request-runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const {editorialAdminService}=await getRequestServices(request,"admin");
 const result=await editorialAdminService.readMockSubjectDrafts();
 return Response.json(result.body,{status:result.status,headers:{"Cache-Control":"private, no-store"}});
}

export async function POST(request:Request){
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")
  return Response.json({error:{message:"Format JSON requis."}},{status:415,headers:{"Cache-Control":"private, no-store"}});
 let body:unknown;
 try{body=await request.json()}catch{return Response.json({error:{message:"Requête JSON invalide."}},{status:400,headers:{"Cache-Control":"private, no-store"}})}
 const {editorialAdminService}=await getRequestServices(request,"admin");
 const result=await editorialAdminService.reviewMockSubjectDraft(body);
 return Response.json(result.body,{status:result.status,headers:{"Cache-Control":"private, no-store"}});
}
