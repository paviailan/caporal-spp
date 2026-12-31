import {describe,it,expect} from "vitest";
import {assertMockPublicationAllowed,buildMockPublicationState,canPublishMock,parseMockPublicationAction,type MockPublicationState} from "./full-mock-publication";
import {buildMockReviewState,type MockReviewEntry} from "./full-mock-review";
const action={action:"publish",subjectId:"test-original",version:1,confirmed:true};
const stamp="2026-12-31T12:00:00.000Z";
const entries:MockReviewEntry[]=[{stage:"source",decision:"approved",comment:null,recordedAt:stamp},{stage:"pedagogical",decision:"approved",comment:null,recordedAt:stamp}];
const read=(latest=true,isOwnVersion=false,events=entries)=>buildMockReviewState({subjectId:action.subjectId,version:1,latest,isOwnVersion,canReview:false,entries:events});
const unpublished:MockPublicationState=buildMockPublicationState({subjectId:action.subjectId,version:1,publishedAt:null,latestPublished:false,withdrawnAt:null,reason:null});
describe("explicit human full mock publication",()=>{
 it("requires exact confirmation/version/fields and a meaningful withdrawal reason",()=>{
  expect(parseMockPublicationAction(action)).toEqual(action);
  expect(parseMockPublicationAction({...action,action:"withdraw",reason:"  correction  "})).toMatchObject({reason:"correction"});
  for(const a of [{...action,confirmed:false},{...action,version:"1"},{...action,actorId:"spoof"},{...action,action:"withdraw",reason:" "},{...action,action:"withdraw",reason:"x".repeat(2001)},{...action,action:"withdraw",reason:"x\u0000"}])expect(()=>parseMockPublicationAction(a)).toThrow();
 });
 it("only eligible nonauthor latest approved draft may be published",()=>{
  expect(canPublishMock(true,read(),unpublished)).toBe(true);
  expect(()=>assertMockPublicationAllowed(read(),unpublished)).not.toThrow();
  expect(canPublishMock(false,read(),unpublished)).toBe(false);
  for(const r of [read(false),read(true,true),read(true,false,[entries[0]]),read(true,false,[])]){expect(canPublishMock(true,r,unpublished)).toBe(false);expect(()=>assertMockPublicationAllowed(r,unpublished)).toThrow();}
  const active=buildMockPublicationState({subjectId:action.subjectId,version:1,publishedAt:stamp,latestPublished:true,withdrawnAt:null,reason:null});
  expect(active.status).toBe("active");expect(()=>assertMockPublicationAllowed(read(),active)).toThrow(/déjà/);
  const old=buildMockPublicationState({subjectId:action.subjectId,version:1,publishedAt:stamp,latestPublished:false,withdrawnAt:null,reason:null});expect(old.status).toBe("superseded");
  const withdrawn=buildMockPublicationState({subjectId:action.subjectId,version:1,publishedAt:stamp,latestPublished:true,withdrawnAt:stamp,reason:"Correction"});expect(withdrawn.status).toBe("withdrawn");expect(canPublishMock(true,read(),withdrawn)).toBe(false);
 });
});
