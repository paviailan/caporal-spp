import {getTrackPedagogicalCatalog} from "./catalog";
import type {ExamTrack} from "./types";
export type LessonStage="source"|"pedagogical"|"expert";
export type LessonStatus="draft"|"published"|"archived";
export interface LessonSource {title:string;url:string;reference:string;verifiedAt:string}
export interface LessonContent {
  title:string;level:"foundation"|"intermediate";objectiveIds:string[];
  summary:string;methods:string[];example:{text:string;question:string;answer:string;reasoning:string};
  exercise:{text:string;question:string;answer:string;reasoning:string};
  sources:LessonSource[];verifiedAt:string;
}
export interface LessonDraft {track:ExamTrack;domainId:string;chapterId:string;version:number;content:LessonContent}
export interface LessonPublic extends LessonDraft {id:string;publishedAt:string}
export interface LessonReview {stage:LessonStage;decision:"approved"|"rejected";comment:string|null;reviewedAt:string}
export interface LessonEditorial extends LessonDraft {id:string;status:LessonStatus;publishedAt:string|null;reviews:LessonReview[];requiresExpertValidation:boolean;isLatest:boolean;canReview:LessonStage[];canPublish:boolean}
export interface LessonChapterCoverage {domainId:string;domainTitle:string;chapterId:string;title:string;available:boolean}
export interface LessonCandidateWorkspace {track:ExamTrack;chapters:LessonChapterCoverage[];selected:{chapterId:string;lesson:LessonPublic|null}|null}
export interface LessonAdminWorkspace {track:ExamTrack;canAuthor:boolean;chapters:(LessonChapterCoverage&{draftCount:number})[];selected:{chapterId:string;versions:LessonEditorial[]}|null}
function record(v:unknown,keys:string[]):Record<string,unknown>{
  if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))throw new Error("Invalid lesson fields");
  return v as Record<string,unknown>;
}
function str(v:unknown,max=4000):string{
  if(typeof v!=="string"||!v.trim()||v.length>max)throw new Error("Invalid lesson text");return v;
}
function date(v:unknown):string{
  const s=str(v,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||new Date(s+"T00:00:00Z").toISOString().slice(0,10)!==s)throw new Error("Invalid verification date");
  return s;
}
export function findLessonChapter(track:ExamTrack,chapterId:string){
  const catalog=getTrackPedagogicalCatalog(track);
  for(const domain of catalog.domains){const chapter=domain.chapters.find(c=>c.id===chapterId);if(chapter)return {domain,chapter};}
  return null;
}
export function validateLessonDraft(value:unknown):LessonDraft{
  const d=record(value,["track","domainId","chapterId","version","content"]);
  if(d.track!=="external-classic"&&d.track!=="external-spv")throw new Error("Invalid lesson track");
  const chapterId=str(d.chapterId,80),domainId=str(d.domainId,80),scope=findLessonChapter(d.track,chapterId);
  if(!scope||scope.domain.id!==domainId||typeof d.version!=="number"||!Number.isSafeInteger(d.version)||d.version<1)throw new Error("Invalid lesson scope or version");
  const c=record(d.content,["title","level","objectiveIds","summary","methods","example","exercise","sources","verifiedAt"]);
  if(c.level!=="foundation"&&c.level!=="intermediate")throw new Error("Invalid lesson level");
  if(!Array.isArray(c.objectiveIds)||!c.objectiveIds.length||c.objectiveIds.some(id=>typeof id!=="string"||!scope.chapter.learningObjectiveIds.includes(id))||new Set(c.objectiveIds).size!==c.objectiveIds.length)throw new Error("Invalid lesson objectives");
  if(!Array.isArray(c.methods)||!c.methods.length||c.methods.length>12)throw new Error("Invalid lesson methods");
  if(!Array.isArray(c.sources)||!c.sources.length||c.sources.length>10)throw new Error("Missing lesson sources");
  const example=(v:unknown)=>{const e=record(v,["text","question","answer","reasoning"]);return {text:str(e.text),question:str(e.question),answer:str(e.answer),reasoning:str(e.reasoning)};};
  const verifiedAt=date(c.verifiedAt);
  const sources=c.sources.map(v=>{const s=record(v,["title","url","reference","verifiedAt"]);const url=str(s.url,1000);let parsed:URL;try{parsed=new URL(url)}catch{throw new Error("Invalid lesson source URL")};if(parsed.protocol!=="https:"||parsed.username||parsed.password)throw new Error("Invalid lesson source URL");return {title:str(s.title,300),url,reference:str(s.reference,500),verifiedAt:date(s.verifiedAt)};});
  return {track:d.track,domainId,chapterId,version:d.version,content:{title:str(c.title,200),level:c.level,objectiveIds:[...c.objectiveIds] as string[],summary:str(c.summary),methods:c.methods.map(m=>str(m)),example:example(c.example),exercise:example(c.exercise),sources,verifiedAt}};
}
export function requiredLessonStages(requiresExpertValidation:boolean):LessonStage[]{
  return requiresExpertValidation?["source","pedagogical","expert"]:["source","pedagogical"];
}
export function lessonCanPublish(status:LessonStatus,reviews:readonly Pick<LessonReview,"stage"|"decision">[],expert:boolean):boolean{
  return status==="draft"&&requiredLessonStages(expert).every(stage=>reviews.some(r=>r.stage===stage&&r.decision==="approved"))&&!reviews.some(r=>r.decision==="rejected");
}
export function lessonCoverage(track:ExamTrack,published:Set<string>):LessonChapterCoverage[]{
  return getTrackPedagogicalCatalog(track).domains.flatMap(d=>d.chapters.map(c=>({domainId:d.id,domainTitle:d.officialLabel,chapterId:c.id,title:c.title,available:published.has(c.id)})));
}

export type LessonCoverageFilter="all"|"draft-only"|"with-drafts"|"published"|"missing";
/** Only filters the authorized coverage metadata, never fetches a draft body. */
export function filterLessonAdminCoverage(chapters:LessonAdminWorkspace["chapters"],domainId:string,filter:LessonCoverageFilter){
 return chapters.filter(c=>(!domainId||c.domainId===domainId)&&(
  filter==="all"||
  (filter==="draft-only"&&!c.available&&c.draftCount>0)||
  (filter==="with-drafts"&&c.draftCount>0)||
  (filter==="published"&&c.available)||
  (filter==="missing"&&!c.available&&c.draftCount===0)));
}


/** Author dates describe verified sources, not a human editorial approval. */
export function validateLessonAuthorDates(content:LessonContent,today:string):void {
  const max=date(today);
  if(content.verifiedAt>max||content.sources.some(s=>s.verifiedAt>max||s.verifiedAt>content.verifiedAt))throw new Error("Les dates de vérification doivent être passées ou d’aujourd’hui, et les sources vérifiées au plus tard à la date de la fiche.");
}
