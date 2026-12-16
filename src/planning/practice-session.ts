import type { LearningErrorCategory } from "./assessment";
import type { ExamTrack } from "./types";
export interface PublishedPracticeQuestion { id:string; version:number; track:ExamTrack; chapterId:string; difficulty:1|2|3|4; status:"published"|"draft"|"suspended"|"archived"; options:{id:string;text:string}[]; correctOptionId:string; explanation:string; }
export interface PracticeAttempt { id:string; questionId:string; questionVersion:number; track:ExamTrack; chapterId:string; learningObjectiveId?:string; difficulty:1|2|3|4; sessionId:string; selectedOptionId:string; correct:boolean; answeredAt:string; errorCategory?:LearningErrorCategory; invalidated?:boolean; technicalInterruption?:boolean; }
export function recordPracticeAnswer(q:PublishedPracticeQuestion,selectedOptionId:string,answeredAt:string,attemptId:string,sessionId:string,errorCategory?:LearningErrorCategory):PracticeAttempt {
 if(!q||typeof q!=="object")throw new Error("A question is required");if(q.status!=="published")throw new Error("Only published questions can be used in practice");
 if(!q.id.trim()||!Number.isInteger(q.version)||q.version<1)throw new Error("Question identity and version are invalid");
 if(!["external-classic","external-spv"].includes(q.track))throw new Error("Unsupported exam track");
 if(!q.chapterId.trim()||q.chapterId!==q.chapterId.trim())throw new Error("Question chapter ID must be non-empty and trimmed");
 if(![1,2,3,4].includes(q.difficulty))throw new Error("Question difficulty must be between 1 and 4");
 if(!Array.isArray(q.options)||q.options.length!==4)throw new Error("A practice question must have four options");
 const ids=q.options.map(o=>o.id);if(ids.some(id=>!id.trim())||new Set(ids).size!==4)throw new Error("Question option IDs must be unique and non-empty");
 if(!ids.includes(q.correctOptionId))throw new Error("Correct option must exist in the question");if(!ids.includes(selectedOptionId))throw new Error("Selected option does not belong to this question");
 if(!attemptId.trim()||attemptId!==attemptId.trim())throw new Error("Attempt ID must be non-empty and trimmed");if(!sessionId.trim()||sessionId!==sessionId.trim())throw new Error("Session ID must be non-empty and trimmed");
 const time=Date.parse(answeredAt);if(!Number.isFinite(time)||new Date(time).toISOString()!==answeredAt)throw new Error("answeredAt must be a valid ISO timestamp");
 const correct=selectedOptionId===q.correctOptionId;const categories:LearningErrorCategory[]=["knowledge-gap","confusion","calculation","misreading","reasoning","rushed"];
 if(errorCategory!==undefined&&!categories.includes(errorCategory))throw new Error("Unsupported learning error category");if(correct&&errorCategory!==undefined)throw new Error("An error category can only be attached to an incorrect answer");
 return {id:attemptId,questionId:q.id,questionVersion:q.version,track:q.track,chapterId:q.chapterId,difficulty:q.difficulty,sessionId,selectedOptionId,correct,answeredAt,...(errorCategory?{errorCategory}:{})};
}
export function summarizePracticeAttempts(attempts:PracticeAttempt[]):{total:number;correct:number;accuracyPercent:number}{
 if(!Array.isArray(attempts))throw new Error("Attempts must be an array");const ids=new Set<string>();for(const a of attempts){if(!a||typeof a.id!=="string"||!a.id.trim()||ids.has(a.id))throw new Error("Attempt IDs must be unique and non-empty");ids.add(a.id);if(typeof a.correct!=="boolean")throw new Error("Attempt correctness must be boolean")}
 const correct=attempts.filter(a=>a.correct).length;return {total:attempts.length,correct,accuracyPercent:attempts.length?Math.round(correct/attempts.length*100):0};
}