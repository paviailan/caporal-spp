import {isAuthenticatedUserId} from "./server-auth";
export const CONTENT_REPORT_KINDS=["lesson","timed-question","mock-question","diagnostic-question","annale","oral-topic","physical-format","beta-lesson","beta-question","beta-mock-question"] as const;
export type ContentReportKind=typeof CONTENT_REPORT_KINDS[number];
export const CONTENT_REPORT_CATEGORIES=["incorrect","ambiguous","outdated","source","technical","other"] as const;
export type ContentReportCategory=typeof CONTENT_REPORT_CATEGORIES[number];
export const CONTENT_REPORT_LABELS:Record<ContentReportKind,string>={lesson:"Fiche de cours","timed-question":"Série chronométrée","mock-question":"Sujet blanc","diagnostic-question":"Diagnostic",annale:"Annale officielle","oral-topic":"Oral","physical-format":"Épreuves physiques","beta-lesson":"Fiche provisoire","beta-question":"QCM provisoire","beta-mock-question":"Sujet blanc provisoire"};
export type ContentReportTarget={kind:"lesson";lessonId:string}|{kind:"beta-lesson"|"beta-question";contentId:string;version:number}|{kind:"timed-question"|"mock-question"|"diagnostic-question"|"beta-mock-question";sessionId:string;questionId:string}|{kind:"annale"|"oral-topic"|"physical-format";resourceId:string};
export type ContentReportSubmission=ContentReportTarget&{category:ContentReportCategory;description:string};
export interface ContentReportRow{id:string;kind:ContentReportKind;track:string;targetKey:string;versionRef:string;itemKey:string;title:string;category:ContentReportCategory;description:string;createdAt:string;resolution:string|null;resolvedAt:string|null;canResolve?:boolean}
export class ContentReportError extends Error{constructor(public status:400|401|403|404|409|429,message:string){super(message)}}
function invalid():never{throw new ContentReportError(400,"Vérifie le signalement et ses champs.")}
function text(v:unknown,max:number):string{if(typeof v!=="string"||!v.trim()||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))return invalid();return v.trim()}
export function parseContentReport(raw:unknown):ContentReportSubmission{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return invalid();const b=raw as Record<string,unknown>;
 const kind=b.kind;if(typeof kind!=="string"||!CONTENT_REPORT_KINDS.includes(kind as ContentReportKind)||!CONTENT_REPORT_CATEGORIES.includes(b.category as ContentReportCategory))return invalid();
 const common={category:b.category as ContentReportCategory,description:text(b.description,2000)},exact=(...keys:string[])=>Object.keys(b).length===keys.length+3&&keys.every(k=>Object.hasOwn(b,k));
 if(kind==="lesson"&&exact("lessonId")&&isAuthenticatedUserId(b.lessonId))return {...common,kind,lessonId:b.lessonId};
 if((kind==="beta-lesson"||kind==="beta-question")&&exact("contentId","version")&&isAuthenticatedUserId(b.contentId)&&typeof b.version==="number"&&Number.isInteger(b.version)&&b.version>0&&b.version<=2147483647)return {...common,kind,contentId:b.contentId,version:b.version};
 if((kind==="timed-question"||kind==="mock-question"||kind==="diagnostic-question"||kind==="beta-mock-question")&&exact("sessionId","questionId")&&isAuthenticatedUserId(b.sessionId)){
  const questionId=b.questionId;if((kind==="mock-question"||kind==="beta-mock-question")?typeof questionId!=="string"||!/^[RMS][0-9]{2}$/.test(questionId):!isAuthenticatedUserId(questionId))return invalid();
  return {...common,kind,sessionId:b.sessionId,questionId:questionId as string};
 }
 if((kind==="annale"||kind==="oral-topic"||kind==="physical-format")&&exact("resourceId")&&typeof b.resourceId==="string"&&/^[a-z0-9-]{1,100}$/.test(b.resourceId))return {...common,kind,resourceId:b.resourceId};
 return invalid();
}
export function parseContentResolution(raw:unknown){if(!raw||typeof raw!=="object"||Array.isArray(raw))return invalid();const b=raw as Record<string,unknown>;if(Object.keys(b).length!==3||b.action!=="resolve"||!isAuthenticatedUserId(b.reportId))return invalid();return {reportId:b.reportId,resolution:text(b.resolution,2000)}}
