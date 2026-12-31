import {getTrackPedagogicalCatalog} from "./catalog";
import {getOfficialMockExamPolicyRecord} from "./official-exam-policy";
import type {ExamTrack} from "./types";
import {fullMockQuestionRange,fullMockQuestionPrefix,type FullMockPartId} from "./full-mock-format";
import {requiredMockReviews,type MockReviewStage} from "./full-mock-review";
export type {FullMockPartId} from "./full-mock-format";

export const MOCK_OPTION_IDS=["A","B","C","D"] as const;
export type MockOptionId=typeof MOCK_OPTION_IDS[number];
export interface MockQuestion {
 id:string; objectiveIds:string[]; prompt:string;
 options:{id:MockOptionId;text:string}[]; correctOptionIds:MockOptionId[];
 explanation:string; evidenceSectionIds:string[];
}
export interface MockDocumentSection {id:string;title:string;text:string}
export interface MockPartDraft {
 id:FullMockPartId; durationMinutes:60; title:string;
 instructions:string; documents:MockDocumentSection[]; questions:MockQuestion[];
}
export interface FullMockDraft {
 id:string;version:number;track:ExamTrack;status:"draft";title:string;authoredAt:string;
 catalogueVersion:string; policyVersion:string;
 sources:{title:string;url:string;reference:string}[];
 scoring:{kind:"exact-match";pointsPerQuestion:1;incorrectPoints:0;blankPoints:0;note:string};
 requiredReviews:readonly MockReviewStage[];parts:MockPartDraft[];
}
export function question(id:string,chapter:string,objectives:number[],prompt:string,options:[string,string,string,string],correct:string,explanation:string,evidenceSectionIds:string[]=[]):MockQuestion{
 return {id,objectiveIds:objectives.map(n=>chapter+"-OBJ-"+String(n).padStart(2,"0")),prompt,
  options:options.map((text,i)=>({id:MOCK_OPTION_IDS[i],text})),
  correctOptionIds:[...correct] as MockOptionId[],explanation,evidenceSectionIds};
}
function assert(ok:unknown,message:string):asserts ok {if(!ok)throw new Error(message)}
/** Fail closed; this is a private draft schema, not a publication mechanism. */
export function validateFullMockDraft(d:FullMockDraft):FullMockDraft{
 assert(d.track==="external-classic"||d.track==="external-spv","Invalid draft track");
 const catalog=getTrackPedagogicalCatalog(d.track),policy=getOfficialMockExamPolicyRecord(d.track);
 assert(d.status==="draft"&&/^[a-z0-9-]+$/.test(d.id)&&Number.isSafeInteger(d.version)&&d.version>0&&d.title.trim()&&/^\d{4}-\d{2}-\d{2}$/.test(d.authoredAt),"Invalid draft identity");
 assert(d.catalogueVersion===catalog.version&&d.policyVersion===policy.version,"Catalogue or policy changed: review required");
 assert(d.scoring.kind==="exact-match"&&d.scoring.pointsPerQuestion===1&&d.scoring.incorrectPoints===0&&d.scoring.blankPoints===0&&d.scoring.note.includes("non officiel"),"Invalid draft grading");
 assert(d.requiredReviews.join(",")===requiredMockReviews(d.track).join(","),"Missing editorial review");
 assert(d.parts.length===policy.parts.length&&d.parts.every((p,i)=>p.id===policy.parts[i].id&&p.durationMinutes===policy.parts[i].durationMinutes),"Invalid exam parts");
 assert(d.sources.length>=4&&d.sources.every(s=>s.title.trim()&&s.reference.trim()&&new URL(s.url).protocol==="https:"),"Missing source references");
 const seen=new Set<string>(),prompts=new Set<string>(),coverage=new Set<string>();
 for(const part of d.parts){
  const reading=part.id==="text-document-qcm";
  const objectiveSet=new Set(catalog.domains.filter(x=>(x.id==="text-document")===reading).flatMap(x=>x.chapters.flatMap(c=>c.learningObjectiveIds)));
  const docIds=new Set(part.documents.map(s=>s.id));
  assert(part.title.trim()&&part.instructions.trim()&&docIds.size===part.documents.length&&part.documents.every(s=>s.id.trim()&&s.title.trim()&&s.text.trim()),"Invalid part metadata");
  const words=part.documents.flatMap(s=>s.text.trim().split(/\s+/)).length;
  const [min,max]=fullMockQuestionRange(part.id);
  assert((reading?words>=600&&words<=1000:part.documents.length===0)&&part.questions.length>=min&&part.questions.length<=max,"Invalid complete part size");
  assert(part.questions.some(q=>q.correctOptionIds.length>1),"Missing multiple-answer question");
  for(const q of part.questions){
   assert(/^[RMS][0-9]{2}$/.test(q.id)&&q.id.startsWith(fullMockQuestionPrefix(part.id))&&!seen.has(q.id)&&q.prompt.trim()&&!prompts.has(q.prompt)&&q.explanation.trim(),"Invalid or duplicate question");
   seen.add(q.id);prompts.add(q.prompt);
   assert(q.options.length===4&&q.options.every((o,i)=>o.id===MOCK_OPTION_IDS[i]&&o.text.trim())&&new Set(q.options.map(o=>o.text.trim().toLowerCase())).size===4,"Invalid options");
   assert(q.correctOptionIds.length>=1&&q.correctOptionIds.length<4&&new Set(q.correctOptionIds).size===q.correctOptionIds.length&&q.correctOptionIds.every(o=>MOCK_OPTION_IDS.includes(o)),"Invalid answer key");
   assert(q.objectiveIds.length>0&&new Set(q.objectiveIds).size===q.objectiveIds.length&&q.objectiveIds.every(o=>objectiveSet.has(o)),"Invalid objective mapping");
   assert(reading?q.evidenceSectionIds.length>0&&new Set(q.evidenceSectionIds).size===q.evidenceSectionIds.length&&q.evidenceSectionIds.every(s=>docIds.has(s)):q.evidenceSectionIds.length===0,"Invalid evidence reference");
   q.objectiveIds.forEach(o=>coverage.add(o));
  }
 }
 assert(catalog.domains.every(d=>d.chapters.every(c=>c.learningObjectiveIds.some(o=>coverage.has(o)))),"Incomplete chapter coverage");
 return d;
}
export function exactMatchPoints(q:MockQuestion,selected:readonly MockOptionId[]):0|1 {
 return selected.length===q.correctOptionIds.length&&new Set(selected).size===selected.length&&selected.every(s=>q.correctOptionIds.includes(s))?1:0;
}
