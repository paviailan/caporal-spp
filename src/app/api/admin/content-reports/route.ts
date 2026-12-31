import { privateJson } from "@/auth/private-response";
import {getRequestServices} from "@/auth/request-runtime";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request){const {contentReportService}=await getRequestServices(request,"content-reports");const r=await contentReportService.queue(new URL(request.url).searchParams);return privateJson(r.body,{status:r.status})}
export async function POST(request:Request){if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return privateJson({error:{message:"Format JSON requis."}},{status:415});let b:unknown;try{const raw=await request.text();if(raw.length>10000)return privateJson({error:{message:"Réponse trop volumineuse."}},{status:413});b=JSON.parse(raw)}catch{return privateJson({error:{message:"Requête invalide."}},{status:400})}const {contentReportService}=await getRequestServices(request,"content-reports");const r=await contentReportService.resolve(b);return privateJson(r.body,{status:r.status})}
