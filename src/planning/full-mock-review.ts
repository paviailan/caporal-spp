export type MockReviewStage="source"|"pedagogical";
export type MockReviewDecision="approved"|"rejected";
export type MockReviewProgress="awaiting-source"|"awaiting-pedagogical"|"correction-required"|"reviewed";
export interface MockReviewEntry{stage:MockReviewStage;decision:MockReviewDecision;comment:string|null;recordedAt:string}
export interface MockReviewState{subjectId:string;version:number;latest:boolean;isOwnVersion:boolean;progress:MockReviewProgress;reviewableStage:MockReviewStage|null;entries:MockReviewEntry[]}
export interface MockReviewAction{action:"review";subjectId:string;version:number;stage:MockReviewStage;decision:MockReviewDecision;comment:string|null;confirmed:true}
export class MockReviewError extends Error{constructor(public status:400|403|404|409,message:string){super(message)}}
export function parseMockReviewAction(raw:unknown):MockReviewAction{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new MockReviewError(400,"Requête invalide.");
 const b=raw as Record<string,unknown>,keys=["action","subjectId","version","stage","decision","comment","confirmed"];
 if(Object.keys(b).length!==keys.length||keys.some(k=>!Object.hasOwn(b,k))||b.action!=="review"||b.confirmed!==true||
 typeof b.subjectId!=="string"||!(/^[a-z0-9-]{1,100}$/).test(b.subjectId)||typeof b.version!=="number"||!Number.isInteger(b.version)||b.version<1||b.version>2147483647||
 (b.stage!=="source"&&b.stage!=="pedagogical")||(b.decision!=="approved"&&b.decision!=="rejected")||
 (b.comment!==null&&(typeof b.comment!=="string"||b.comment.length>2000)))throw new MockReviewError(400,"Choix ou confirmation de relecture invalide.");
 const comment=typeof b.comment==="string"?b.comment.trim()||null:null;
 if(b.decision==="rejected"&&!comment)throw new MockReviewError(400,"Un refus doit être motivé.");
 return {action:"review",subjectId:b.subjectId,version:b.version,stage:b.stage,decision:b.decision,comment,confirmed:true};
}
export function mockReviewProgress(entries:readonly MockReviewEntry[]):MockReviewProgress {
 if(entries.some(e=>e.decision==="rejected"))return "correction-required";
 if(!entries.some(e=>e.stage==="source"&&e.decision==="approved"))return "awaiting-source";
 return entries.some(e=>e.stage==="pedagogical"&&e.decision==="approved")?"reviewed":"awaiting-pedagogical";
}
export function buildMockReviewState(input:{subjectId:string;version:number;latest:boolean;isOwnVersion:boolean;canReview:boolean;entries:MockReviewEntry[]}):MockReviewState{
 const progress=mockReviewProgress(input.entries);
 const reviewableStage=input.latest&&!input.isOwnVersion&&input.canReview?
   progress==="awaiting-source"?"source":progress==="awaiting-pedagogical"?"pedagogical":null:null;
 return {subjectId:input.subjectId,version:input.version,latest:input.latest,isOwnVersion:input.isOwnVersion,progress,reviewableStage,entries:input.entries};
}
export function assertMockReviewAllowed(state:MockReviewState,action:MockReviewAction){
 if(state.isOwnVersion)throw new MockReviewError(403,"L’auteur ne peut pas valider sa propre version.");
 if(!state.latest)throw new MockReviewError(409,"Cette version n’est plus la plus récente. Actualise.");
 if(state.reviewableStage!==action.stage)throw new MockReviewError(409,"Cette étape n’est plus ouverte. Actualise les relectures.");
}
