import {describe,it,expect} from "vitest";
import {syntheticDraft} from "./full-mock-subject.fixture";
import {validateFullMockDraft} from "./full-mock-subject";
import {createMockRevisedDraft,editableMockContent,parseMockEditableContent} from "./full-mock-authoring";
import {buildMockReviewState,type MockReviewEntry} from "./full-mock-review";
import {assertMockPublicationAllowed,buildMockPublicationState,canPublishMock} from "./full-mock-publication";
import {parseFullMockAction} from "./candidate-full-mock-service";
const spv=syntheticDraft("external-spv"),classic=syntheticDraft(),stamp="2026-12-31T12:00:00.000Z";
describe("SPV full mock format, authoring and qualified review",()=>{
 it("validates the 2 × 60min SPV subject, fifty Sxx questions and all chapters, while classic stays unchanged",()=>{
  expect(validateFullMockDraft(spv)).toBe(spv);
  expect(spv.parts.map(p=>[p.id,p.durationMinutes,p.questions.length])).toEqual([["text-document-qcm",60,25],["spv-competencies-qcm",60,50]]);
  expect(spv.requiredReviews).toEqual(["source","pedagogical","expert"]);
  expect(validateFullMockDraft(classic)).toBe(classic);expect(classic.requiredReviews).toEqual(["source","pedagogical"]);
  expect(parseMockEditableContent(editableMockContent(spv)).parts[1].questions).toHaveLength(50);
 });
 it("rejects foreign parts/objectives, missing expert requirement and wrong count",()=>{
  const changes=[
   (d:typeof spv)=>{d.parts[1]=structuredClone(classic.parts[1])},
   (d:typeof spv)=>{d.parts[1].questions[0].objectiveIds=["MATH-01-OBJ-01"]},
   (d:typeof spv)=>{d.requiredReviews=["source","pedagogical"]},
   (d:typeof spv)=>{d.parts[1].questions=d.parts[1].questions.slice(0,44)},
   (d:typeof spv)=>{d.parts[1].questions[0].id="M01"}
  ];
  for(const edit of changes){const d=structuredClone(spv);edit(d);expect(()=>validateFullMockDraft(d)).toThrow();}
  const revised=createMockRevisedDraft(spv,{...editableMockContent(spv),title:"SPV correction synthétique"},"2026-12-31");
  expect(revised).toMatchObject({track:"external-spv",version:2,requiredReviews:["source","pedagogical","expert"]});
  expect(()=>createMockRevisedDraft(spv,editableMockContent(classic),"2026-12-31")).toThrow();
 });
 it("requires expert after source and pedagogical, admin alone cannot expert, no self review and no two-review publication",()=>{
  const entries:MockReviewEntry[]=[{stage:"source",decision:"approved",comment:null,recordedAt:stamp},{stage:"pedagogical",decision:"approved",comment:null,recordedAt:stamp}];
  const base={subjectId:spv.id,version:1,track:"external-spv" as const,latest:true,isOwnVersion:false,entries};
  const pub=buildMockPublicationState({subjectId:spv.id,version:1,publishedAt:null,latestPublished:false,withdrawnAt:null,reason:null});
  const admin=buildMockReviewState({...base,canReview:true,canExpert:false});
  expect(admin).toMatchObject({progress:"awaiting-expert",reviewableStage:null});
  expect(canPublishMock(true,admin,pub)).toBe(false);expect(()=>assertMockPublicationAllowed(admin,pub)).toThrow();
  expect(buildMockReviewState({...base,canReview:false,canExpert:true}).reviewableStage).toBe("expert");
  expect(buildMockReviewState({...base,isOwnVersion:true,canReview:true,canExpert:true}).reviewableStage).toBeNull();
  expect(buildMockReviewState({...base,entries:[],canReview:false,canExpert:true}).reviewableStage).toBeNull();
  const reviewed=buildMockReviewState({...base,entries:[...entries,{stage:"expert",decision:"approved",comment:null,recordedAt:stamp}],canReview:false,canExpert:true});
  expect(reviewed.progress).toBe("reviewed");expect(canPublishMock(true,reviewed,pub)).toBe(true);
  expect(buildMockReviewState({...base,entries:[...entries,{stage:"expert",decision:"rejected",comment:"Fixture",recordedAt:stamp}],canReview:true,canExpert:true}).progress).toBe("correction-required");
 });
 it("supports specialist input Sxx and SPV part only as a recognized action, not as publication",()=>{
  const prep="21000000-0000-4000-8000-000000000001",id="31000000-0000-4000-8000-000000000001";
  expect(parseFullMockAction({action:"start",preparationId:prep,subjectId:spv.id,version:1,partId:"spv-competencies-qcm"})).toMatchObject({partId:"spv-competencies-qcm"});
  expect(parseFullMockAction({action:"answer",preparationId:prep,sessionId:id,questionId:"S01",selectedOptionIds:["A","C"]})).toMatchObject({questionId:"S01"});
 });
});
