import {ContentReportError, type ContentReportRow} from "./content-report";
import {isAuthenticatedUserId} from "./server-auth";

export type FeedbackSource="classic"|"content";
export type FeedbackFilter="open"|"resolved"|"all";
export interface FeedbackAdminRow extends Omit<ContentReportRow,"kind"|"category"> {
 source:FeedbackSource;
 kind:ContentReportRow["kind"]|"classic-question";
 category:string;
 suggestedAnswer:string|null;
 canResolve:boolean;
}
export interface FeedbackAdminRepository {
 queue(sessionToken:string,filter:FeedbackFilter,offset:number):Promise<{entries:FeedbackAdminRow[];nextOffset:number|null}>;
 resolve(sessionToken:string,source:FeedbackSource,reportId:string,resolution:string):Promise<{id:string;duplicate:boolean}>;
}
/** An opaque token from Better Auth's validated server-side session only. */
export interface FeedbackSessionProvider {getVerifiedSessionToken():Promise<string|null>}
function invalid():never{throw new ContentReportError(400,"Vérifie les champs du traitement.")}
export function parseFeedbackResolution(raw:unknown){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return invalid();
 const b=raw as Record<string,unknown>;
 if(Object.keys(b).length!==4||b.action!=="resolve"||(b.source!=="content"&&b.source!=="classic")||!isAuthenticatedUserId(b.reportId)||typeof b.resolution!=="string"||!b.resolution.trim()||b.resolution.length>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(b.resolution))return invalid();
 return {source:b.source,reportId:b.reportId,resolution:b.resolution.trim()} as {source:FeedbackSource;reportId:string;resolution:string};
}
export function createFeedbackAdminService(input:{session:FeedbackSessionProvider;repository:FeedbackAdminRepository}){
 async function handle(work:(token:string)=>Promise<unknown>){
  try{const token=await input.session.getVerifiedSessionToken();if(!token)throw new ContentReportError(401,"Connecte-toi pour accéder aux signalements.");return {status:200,body:{data:await work(token)}};}
  catch(e){return {status:e instanceof ContentReportError?e.status:500,body:{error:{message:e instanceof ContentReportError?e.message:"Signalements momentanément indisponibles. Réessaie."}}};}
 }
 return {
  queue:(q:URLSearchParams)=>handle(token=>{const keys=[...q.keys()];if(keys.some(k=>k!=="status"&&k!=="offset")||new Set(keys).size!==keys.length)return invalid();const filter=q.get("status")??"open",offset=q.get("offset")??"0";if(!["open","resolved","all"].includes(filter)||!/^\d{1,4}$/.test(offset)||Number(offset)>5000)return invalid();return input.repository.queue(token,filter as FeedbackFilter,Number(offset));}),
  resolve:(raw:unknown)=>handle(token=>{const a=parseFeedbackResolution(raw);return input.repository.resolve(token,a.source,a.reportId,a.resolution);})
 };
}
