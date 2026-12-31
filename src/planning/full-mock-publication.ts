import {MockReviewError,type MockReviewState} from "./full-mock-review";
export type MockPublicationStatus="unpublished"|"active"|"superseded"|"withdrawn";
export interface MockPublicationState{subjectId:string;version:number;status:MockPublicationStatus;publishedAt:string|null;withdrawnAt:string|null;reason:string|null}
export type MockPublicationAction=
 |{action:"publish";subjectId:string;version:number;confirmed:true}
 |{action:"withdraw";subjectId:string;version:number;reason:string;confirmed:true};
export function parseMockPublicationAction(raw:unknown):MockPublicationAction{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new MockReviewError(400,"Requête de publication invalide.");
 const b=raw as Record<string,unknown>,keys=b.action==="publish"?["action","subjectId","version","confirmed"]:["action","subjectId","version","reason","confirmed"];
 if(Object.keys(b).length!==keys.length||keys.some(k=>!Object.hasOwn(b,k))||b.confirmed!==true||
 typeof b.subjectId!=="string"||!(/^[a-z0-9-]{1,100}$/).test(b.subjectId)||typeof b.version!=="number"||!Number.isInteger(b.version)||b.version<1||b.version>2147483647)
 throw new MockReviewError(400,"Version ou confirmation invalide.");
 if(b.action==="publish")return {action:b.action,subjectId:b.subjectId,version:b.version,confirmed:true};
 if(b.action!=="withdraw"||typeof b.reason!=="string"||!b.reason.trim()||b.reason.length>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(b.reason))throw new MockReviewError(400,"Un retrait doit être motivé (2 000 caractères maximum).");
 return {action:b.action,subjectId:b.subjectId,version:b.version,reason:b.reason.trim(),confirmed:true};
}
export function buildMockPublicationState(input:{subjectId:string;version:number;publishedAt:string|null;latestPublished:boolean;withdrawnAt:string|null;reason:string|null}):MockPublicationState{
 const status=!input.publishedAt?"unpublished":input.withdrawnAt?"withdrawn":input.latestPublished?"active":"superseded";
 return {subjectId:input.subjectId,version:input.version,status,publishedAt:input.publishedAt,withdrawnAt:input.withdrawnAt,reason:input.reason};
}
export function assertMockPublicationAllowed(review:MockReviewState,publication:MockPublicationState){
 if(review.isOwnVersion)throw new MockReviewError(403,"L’auteur ne peut pas publier sa propre version.");
 if(!review.latest)throw new MockReviewError(409,"Cette version n’est plus la plus récente. Actualise.");
 if(publication.status!=="unpublished")throw new MockReviewError(409,"Cette version a déjà été publiée. Crée une nouvelle version pour la republier.");
 if(review.progress!=="reviewed"||review.entries.length!==review.requiredStages.length)throw new MockReviewError(409,"Toutes les relectures humaines requises doivent être positives avant publication.");
}
export function canPublishMock(admin:boolean,review:MockReviewState|undefined,publication:MockPublicationState|undefined):boolean{
 return admin&&!!review&&!!publication&&review.latest&&!review.isOwnVersion&&review.progress==="reviewed"&&review.entries.length===review.requiredStages.length&&publication.status==="unpublished";
}
