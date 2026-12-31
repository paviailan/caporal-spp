import {getRequestServices} from "@/auth/request-runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const {editorialAdminService}=await getRequestServices(request,"admin");
 const result=await editorialAdminService.readMockSubjectDrafts();
 return Response.json(result.body,{status:result.status,headers:{"Cache-Control":"private, no-store"}});
}
