import type {ContentSource} from "./content-source";
import {exactMatchPoints,MOCK_OPTION_IDS,type FullMockPartId,type MockOptionId,type MockPartDraft} from "./full-mock-subject";
import type {ExamTrack} from "./types";
export const FULL_MOCK_GRADING_VERSION="exact-set-v1" as const;
export type FullMockStatus="in-progress"|"submitted"|"expired";
export type FullMockAnswers=Record<string,MockOptionId[]>;
export interface FullMockSession{id:string;subjectId:string;version:number;subjectTitle:string;part:MockPartDraft;status:FullMockStatus;startedAt:string;finishedAt:string|null;answers:FullMockAnswers;result:FullMockResult|null}
export interface FullMockResultItem{id:string;prompt:string;options:{id:MockOptionId;text:string}[];selectedOptionIds:MockOptionId[];correctOptionIds:MockOptionId[];points:0|1;explanation:string}
export interface FullMockResult{gradingVersion:typeof FULL_MOCK_GRADING_VERSION;points:number;total:number;percentage:number;items:FullMockResultItem[]}
export interface FullMockSummary{id:string;subjectId:string;version:number;subjectTitle:string;partId:FullMockPartId;status:Exclude<FullMockStatus,"in-progress">;startedAt:string;finishedAt:string;points:number;total:number;percentage:number}
export interface FullMockSubjectCard{id:string;version:number;title:string;parts:{id:FullMockPartId;title:string;durationMinutes:60;questionCount:number}[]}
export interface FullMockSessionView{id:string;subjectId:string;version:number;subjectTitle:string;part:{id:FullMockPartId;title:string;durationMinutes:60;instructions:string;documents:{id:string;title:string;text:string}[];questions:{id:string;prompt:string;options:{id:MockOptionId;text:string}[]}[]};startedAt:string;deadlineAt:string;serverTime:string;remainingSeconds:number;answers:FullMockAnswers}
export interface FullMockWorkspace{preparationId:string;track:ExamTrack;provisional?:true;subjects:FullMockSubjectCard[];current:FullMockSessionView|null;recent:FullMockSummary[];result:{session:FullMockSummary;correction:FullMockResult;sources?:ContentSource[]}|null}
export class FullMockSessionError extends Error{constructor(public status:400|404|409,message:string){super(message)}}
export function normalizeMockChoices(raw:unknown):MockOptionId[]{
 if(!Array.isArray(raw)||raw.length>4||new Set(raw).size!==raw.length||raw.some(o=>typeof o!=="string"||!MOCK_OPTION_IDS.includes(o as MockOptionId)))throw new FullMockSessionError(400,"Choix invalides.");
 return MOCK_OPTION_IDS.filter(o=>raw.includes(o));
}
export function setMockAnswer(part:MockPartDraft,answers:FullMockAnswers,questionId:string,selection:unknown):FullMockAnswers{
 if(!part.questions.some(q=>q.id===questionId))throw new FullMockSessionError(404,"Question introuvable.");
 const choices=normalizeMockChoices(selection),next={...answers};if(choices.length)next[questionId]=choices;else delete next[questionId];return next;
}
export function gradeFullMockPart(part:MockPartDraft,answers:FullMockAnswers):FullMockResult{
 const items=part.questions.map(q=>{
  const selectedOptionIds=normalizeMockChoices(answers[q.id]??[]);
  return {id:q.id,prompt:q.prompt,options:q.options.map(o=>({id:o.id,text:o.text})),selectedOptionIds,correctOptionIds:[...q.correctOptionIds],points:exactMatchPoints(q,selectedOptionIds),explanation:q.explanation};
 });
 const total=items.length;if(total===0)throw new Error("Empty full mock part");
 const points=items.reduce((sum,q)=>sum+q.points,0);
 return {gradingVersion:FULL_MOCK_GRADING_VERSION,points,total,percentage:Math.round(points*100/total),items};
}
export function projectFullMockSession(session:FullMockSession,now:string):FullMockSessionView{
 if(session.status!=="in-progress")throw new Error("Closed mock is not active");
 const start=Date.parse(session.startedAt),server=Date.parse(now);
 if(!Number.isFinite(start)||!Number.isFinite(server))throw new Error("Invalid time");
 const part=session.part;
 // Build explicit DTO, never spread questions or snapshot; keys and rationale remain server-side.
 return {id:session.id,subjectId:session.subjectId,version:session.version,subjectTitle:session.subjectTitle,part:{
  id:part.id,title:part.title,durationMinutes:60,instructions:part.instructions,
  documents:part.documents.map(d=>({id:d.id,title:d.title,text:d.text})),
  questions:part.questions.map(q=>({id:q.id,prompt:q.prompt,options:q.options.map(o=>({id:o.id,text:o.text}))}))
 },startedAt:session.startedAt,deadlineAt:new Date(start+3600000).toISOString(),serverTime:now,remainingSeconds:Math.max(0,Math.min(3600,Math.ceil((start+3600000-server)/1000))),answers:Object.fromEntries(Object.entries(session.answers).map(([id,v])=>[id,[...v]]))};
}
export function summarizeFullMock(s:FullMockSession):FullMockSummary{
 if(s.status==="in-progress"||!s.finishedAt||!s.result)throw new Error("Mock result is not closed");
 return {id:s.id,subjectId:s.subjectId,version:s.version,subjectTitle:s.subjectTitle,partId:s.part.id,status:s.status,startedAt:s.startedAt,finishedAt:s.finishedAt,points:s.result.points,total:s.result.total,percentage:s.result.percentage};
}
