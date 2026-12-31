import {describe,it,expect,vi} from "vitest";
import {readingLessonDrafts} from "../content/reading-lesson-drafts";
import {validateLessonDraft,lessonCanPublish,lessonCoverage,requiredLessonStages} from "./lessons";
import {createCandidateLessonService,parseLessonMutation} from "./candidate-lesson-service";
import {authorizeEditorialAction} from "./editorial-authorization";
const id="11000000-0000-4000-8000-000000000001";
describe("versioned reading lessons",()=>{
 it("covers every reading chapter and all learning objectives independently in both tracks",()=>{
  expect(readingLessonDrafts).toHaveLength(10);
  for(const track of ["external-classic","external-spv"] as const){
   const entries=readingLessonDrafts.filter(d=>d.track===track);
   expect(entries.map(d=>d.chapterId)).toEqual(["TEXT-01","TEXT-02","TEXT-03","TEXT-04","TEXT-05"]);
   for(const d of entries){expect(validateLessonDraft(d)).toEqual(d);expect(d.content.objectiveIds).toHaveLength(3);expect(d.content.exercise.answer).toBeTruthy();expect(d.content.example.reasoning).toBeTruthy();}
  }
 });
 it("rejects foreign objectives, invalid track/domain, missing source and injected status",()=>{
  const base=readingLessonDrafts[0];
  for(const x of [{...base,status:"published"},{...base,domainId:"spv-fire"},{...base,version:0},{...base,content:{...base.content,objectiveIds:["MATH-01-OBJ-01"]}},{...base,content:{...base.content,sources:[]}},{...base,content:{...base.content,sources:[{...base.content.sources[0],url:"javascript:alert(1)"}]}}])expect(()=>validateLessonDraft(x)).toThrow();
 });
 it("requires source and pedagogy, adds expert where required, rejects any negative review",()=>{
   const approve=[{stage:"source" as const,decision:"approved" as const},{stage:"pedagogical" as const,decision:"approved" as const}];
   expect(lessonCanPublish("draft",[],false)).toBe(false);
   expect(lessonCanPublish("draft",approve,false)).toBe(true);
   expect(lessonCanPublish("draft",approve,true)).toBe(false);
   expect(lessonCanPublish("draft",[...approve,{stage:"expert",decision:"approved"}],true)).toBe(true);
   expect(lessonCanPublish("draft",[...approve,{stage:"expert",decision:"rejected"}],true)).toBe(false);
   expect(lessonCanPublish("published",approve,false)).toBe(false);
   expect(requiredLessonStages(true)).toEqual(["source","pedagogical","expert"]);
 });
 it("candidate coverage identifies only published chapters, not draft status",()=>{
   const rows=lessonCoverage("external-spv",new Set(["TEXT-01"]));
   expect(rows.filter(x=>x.available).map(x=>x.chapterId)).toEqual(["TEXT-01"]);
   expect(JSON.stringify(rows)).not.toContain("draft");
 });
 it("enforces role distinction for lessons",async()=>{
   const repo=(role:string)=>({getRolesForUser:async()=>[role]});
   await expect(authorizeEditorialAction({repository:repo("candidate"),authenticatedUserId:id,action:"lessons.read"})).rejects.toThrow();
   await expect(authorizeEditorialAction({repository:repo("editor"),authenticatedUserId:id,action:"lessons.approve-source"})).resolves.toBeTruthy();
   await expect(authorizeEditorialAction({repository:repo("editor"),authenticatedUserId:id,action:"lessons.publish"})).rejects.toThrow();
   await expect(authorizeEditorialAction({repository:repo("expert_validator"),authenticatedUserId:id,action:"lessons.approve-expert"})).resolves.toBeTruthy();
   await expect(authorizeEditorialAction({repository:repo("admin"),authenticatedUserId:id,action:"lessons.publish"})).resolves.toBeTruthy();
 });
 it("rejects self-supplied actor/status, duplicate query keys and unreasoned refusal",async()=>{
   const a={action:"review",id,track:"external-classic",chapterId:"TEXT-01",stage:"source",decision:"approved",comment:null};
   expect(parseLessonMutation(a)).toEqual(a);
   expect(()=>parseLessonMutation({...a,reviewerId:id})).toThrow();
   expect(()=>parseLessonMutation({...a,decision:"rejected"})).toThrow();
   expect(()=>parseLessonMutation({...a,comment:"x".repeat(2001)})).toThrow();
   const repo={candidateWorkspace:vi.fn(),adminWorkspace:vi.fn(),mutate:vi.fn()};
   const anon=createCandidateLessonService({authenticator:{getAuthenticatedUserId:async()=>null},repository:repo});
   expect((await anon.candidate(new URLSearchParams())).status).toBe(401);
   expect((await anon.admin(new URLSearchParams())).status).toBe(401);
   expect((await anon.mutate(a)).status).toBe(401);
   const service=createCandidateLessonService({authenticator:{getAuthenticatedUserId:async()=>id},repository:repo});
   expect((await service.candidate(new URLSearchParams("track=external-spv"))).status).toBe(400);
   expect((await service.candidate(new URLSearchParams("chapter=TEXT-01&chapter=TEXT-02"))).status).toBe(400);
   expect(repo.candidateWorkspace).not.toHaveBeenCalled();
   repo.candidateWorkspace.mockResolvedValue({chapters:[],selected:null});
   expect((await service.candidate(new URLSearchParams("chapter=TEXT-01"))).status).toBe(200);
   expect(repo.candidateWorkspace).toHaveBeenCalledWith(id,"TEXT-01");
 });
});

describe("lesson editorial coverage filters",()=>{
 it("distinguishes draft-only, published with a pending revision, and missing by domain",async()=>{
  const {filterLessonAdminCoverage}=await import("./lessons");
  const rows=[
   {domainId:"text",domainTitle:"Lecture",chapterId:"TEXT-01",title:"Texte 1",available:false,draftCount:1},
   {domainId:"math",domainTitle:"Maths",chapterId:"MATH-01",title:"Maths 1",available:true,draftCount:1},
   {domainId:"math",domainTitle:"Maths",chapterId:"MATH-02",title:"Maths 2",available:false,draftCount:0}
  ];
  expect(filterLessonAdminCoverage(rows,"","draft-only").map(c=>c.chapterId)).toEqual(["TEXT-01"]);
  expect(filterLessonAdminCoverage(rows,"math","with-drafts").map(c=>c.chapterId)).toEqual(["MATH-01"]);
  expect(filterLessonAdminCoverage(rows,"","published").map(c=>c.chapterId)).toEqual(["MATH-01"]);
  expect(filterLessonAdminCoverage(rows,"math","missing").map(c=>c.chapterId)).toEqual(["MATH-02"]);
 });
});
