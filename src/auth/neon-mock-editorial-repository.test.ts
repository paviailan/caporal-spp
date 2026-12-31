import {describe,it,expect,vi} from "vitest";
import type {Pool} from "pg";
import {createNeonMockEditorialRepository} from "./neon-mock-editorial-repository";
import {syntheticDraft} from "../planning/full-mock-subject.fixture";
import {editableMockContent,type MockRevisionAction} from "../planning/full-mock-authoring";
import {parseMockReviewAction,type MockReviewAction,type MockReviewEntry} from "../planning/full-mock-review";
const actor="10000000-0000-4000-8000-000000000001",other="10000000-0000-4000-8000-000000000002",timestamp="2026-12-31T12:00:00.000Z";
const action:MockReviewAction={action:"review",subjectId:"test-original",version:1,stage:"source",decision:"approved",comment:null,confirmed:true};
function fixture(role="editor",author=other,latest=1,track:"external-classic"|"external-spv"="external-classic"){
 const content={...syntheticDraft(track),version:latest};const entries:MockReviewEntry[]=[],calls:{sql:string;params?:unknown[]}[]=[];
 let publication:Record<string,unknown>|null=null;
 const client={query:vi.fn(async(sql:string,params?:unknown[])=>{
  calls.push({sql,params});
  if(sql.includes("from app_private.user_roles"))return {rows:[{role}]};
  if(sql.startsWith("select version,authored_by,content"))return {rows:[{version:latest,authored_by:author,content,authored_at:"2026-12-31"}]};
  if(sql.includes("select d.content"))return {rows:[{subject_id:content.id,version:latest,authored_by:author,content,latest:true,entries:[...entries],...(publication?.version===latest?{...publication,latest_published:true}:{})}]};
  if(sql.startsWith("select p.subject_id"))return {rows:publication?[publication]:[]};
  if(sql.startsWith("insert into app_private.full_mock_subject_publications")){
   publication={subject_id:params![0],version:params![1],published_at:timestamp,withdrawn_at:null,reason:null};return {rows:[publication]};
  }
  if(sql.startsWith("insert into app_private.full_mock_subject_withdrawals")){
   publication={...publication,withdrawn_at:timestamp,reason:params![3]};return {rows:[{withdrawn_at:timestamp,reason:params![3]}]};
  }
  if(sql.includes("select (select coalesce"))return {rows:[{entries:[...entries]}]};
  if(sql.includes("insert into app_private.full_mock_subject_reviews")){
   const e={stage:params![2],decision:params![3],comment:params![5],recordedAt:timestamp} as MockReviewEntry;
   entries.push(e);return {rows:[e]};
  }
  return {rows:[]};
 }),release:vi.fn()};
 return {calls,entries,repo:createNeonMockEditorialRepository({connect:async()=>client} as unknown as Pool)};
}
describe("mock review request validation",()=>{
 it("requires explicit confirmation and a reason for rejection",()=>{
  for(const raw of [{...action,confirmed:false},{...action,reviewerId:other},{...action,version:"1"},{...action,decision:"rejected",comment:"  "},{...action,stage:"publish"},{...action,subjectId:"../subject"}])
   expect(()=>parseMockReviewAction(raw)).toThrow();
  expect(parseMockReviewAction({...action,decision:"rejected",comment:"  Correction  "}).comment).toBe("Correction");
 });
});
describe("private mock editorial transactions",()=>{
 it("locks exact version and verifies role before source then pedagogy, never publishing",async()=>{
  const f=fixture();let state=await f.repo.review(actor,action);
  expect(state).toMatchObject({progress:"awaiting-pedagogical",reviewableStage:"pedagogical",entries:[{stage:"source",decision:"approved"}]});
  expect(f.calls.find(c=>c.sql.includes("pg_advisory_xact_lock"))?.params).toEqual([action.subjectId]);
  expect(f.calls.find(c=>c.sql.includes("insert into"))?.params).toEqual([action.subjectId,1,"source","approved",actor,null]);
  state=await f.repo.review(actor,{...action,stage:"pedagogical"});expect(state.progress).toBe("reviewed");expect(state.reviewableStage).toBeNull();
  expect((await f.repo.read(actor)).drafts[0].status).toBe("draft");
  expect(f.calls.some(c=>/update app_private.full_mock_subject_drafts|candidate_program|insert into app_private.full_mock_subject_publications/i.test(c.sql))).toBe(false);
 });
 it("refusal prevents any further approval of that version",async()=>{
  const f=fixture();const s=await f.repo.review(actor,{...action,decision:"rejected",comment:"Correction requise"});
  expect(s.progress).toBe("correction-required");expect(s.reviewableStage).toBeNull();
  await expect(f.repo.review(actor,action)).rejects.toMatchObject({status:409});
  expect(f.entries).toHaveLength(1);
 });
 it("rejects stale version, duplicate stage, wrong order and self-review without insert",async()=>{
  const stale=fixture("editor",other,2);await expect(stale.repo.review(actor,action)).rejects.toMatchObject({status:409});expect(stale.entries).toHaveLength(0);
  const own=fixture("editor",actor);await expect(own.repo.review(actor,action)).rejects.toMatchObject({status:403});expect((await own.repo.read(actor)).reviewStates[0].reviewableStage).toBeNull();
  const next=fixture();await expect(next.repo.review(actor,{...action,stage:"pedagogical"})).rejects.toMatchObject({status:409});expect(next.entries).toHaveLength(0);
  await next.repo.review(actor,action);await expect(next.repo.review(actor,action)).rejects.toMatchObject({status:409});expect(next.entries).toHaveLength(1);
 });
 it.each(["candidate","expert_validator"])("rejects mutation by %s before accessing the subject",async role=>{
  const f=fixture(role);await expect(f.repo.review(actor,action)).rejects.toThrow(/insufficient editorial permissions/);
  expect(f.entries).toHaveLength(0);expect(f.calls.some(c=>c.sql.includes("full_mock_subject_drafts"))).toBe(false);
  expect(f.calls.at(-1)?.sql).toBe("rollback");
 });
 it("expert can inspect but cannot review; new version has no inherited states",async()=>{
  const expert=fixture("expert_validator");expect((await expert.repo.read(actor)).reviewStates[0].reviewableStage).toBeNull();
  const revised=fixture("editor",other,2);expect((await revised.repo.read(actor)).reviewStates[0]).toMatchObject({version:2,entries:[],progress:"awaiting-source",reviewableStage:"source"});
 });
});

describe("private mock subject version authoring",()=>{
 const content=editableMockContent(syntheticDraft());
 const revision:MockRevisionAction={action:"create-version",subjectId:"test-original",baseVersion:1,content:{...content,title:"Correction synthétique"},confirmed:true};
 it("locks exact subject, derives immutable new version and actor, and never copies reviews",async()=>{
  const f=fixture();f.entries.push({stage:"source",decision:"approved",comment:null,recordedAt:timestamp});
  const result=await f.repo.revise(actor,revision);
  expect(result.draft).toMatchObject({version:2,title:"Correction synthétique",authoredAt:"2026-12-31",status:"draft"});
  expect(result.reviewState).toMatchObject({progress:"awaiting-source",reviewableStage:null,isOwnVersion:true,entries:[]});
  const insert=f.calls.find(c=>c.sql.includes("insert into app_private.full_mock_subject_drafts"))!;
  expect(insert.params?.slice(0,3)).toEqual(["test-original",2,"external-classic"]);expect(insert.params?.[4]).toBe(actor);
  expect(JSON.parse(String(insert.params?.[3]))).toEqual(result.draft);
  expect(f.calls.some(c=>/update app_private.full_mock_subject|insert into app_private.full_mock_subject_reviews/.test(c.sql))).toBe(false);
  expect(f.entries).toHaveLength(1);
 });
 it("rejects stale and identical revisions before insertion",async()=>{
  const f=fixture("editor",other,2);await expect(f.repo.revise(actor,revision)).rejects.toMatchObject({status:409});
  const same=fixture();await expect(same.repo.revise(actor,{...revision,content})).rejects.toMatchObject({status:409});
  for(const v of [f,same])expect(v.calls.some(c=>c.sql.includes("insert into app_private.full_mock_subject_drafts"))).toBe(false);
 });
 it.each(["candidate","expert_validator"])("rejects authoring by %s before reading the draft",async role=>{
  const f=fixture(role);await expect(f.repo.revise(actor,revision)).rejects.toThrow(/insufficient editorial permissions/);expect(f.calls.some(c=>c.sql.includes("full_mock_subject_drafts"))).toBe(false);
 });
});


describe("administrative full mock publication and withdrawal",()=>{
 const publish={action:"publish",subjectId:"test-original",version:1,confirmed:true};
 const approved:MockReviewEntry[]=[{stage:"source",decision:"approved",comment:null,recordedAt:timestamp},{stage:"pedagogical",decision:"approved",comment:null,recordedAt:timestamp}];
 it("requires admin role, two actual reviews, latest exact version and nonauthor",async()=>{
  for(const role of ["candidate","editor","expert_validator"]){const f=fixture(role);await expect(f.repo.publication(actor,publish)).rejects.toThrow(/insufficient editorial permissions/);expect(f.calls.some(c=>c.sql.includes("full_mock_subject_publications"))).toBe(false);}
  const unreviewed=fixture("admin");await expect(unreviewed.repo.publication(actor,publish)).rejects.toMatchObject({status:409});
  const own=fixture("admin",actor);own.entries.push(...approved);await expect(own.repo.publication(actor,publish)).rejects.toMatchObject({status:403});
  const stale=fixture("admin",other,2);stale.entries.push(...approved);await expect(stale.repo.publication(actor,publish)).rejects.toMatchObject({status:409});
  for(const f of [unreviewed,own,stale])expect(f.calls.some(c=>c.sql.startsWith("insert into app_private.full_mock_subject_publications"))).toBe(false);
 });
 it("inserts one publication explicitly, rejects duplicates, withdraws with reason and never republishes same version",async()=>{
  const f=fixture("admin");f.entries.push(...approved);
  const s=await f.repo.publication(actor,publish);expect(s).toMatchObject({status:"active",publishedAt:timestamp});
  expect(f.calls.find(c=>c.sql.includes("pg_advisory_xact_lock"))?.params).toEqual(["test-original"]);
  expect(f.calls.find(c=>c.sql.startsWith("insert into app_private.full_mock_subject_publications"))?.params).toEqual(["test-original",1,"external-classic",actor]);
  await expect(f.repo.publication(actor,publish)).rejects.toMatchObject({status:409});
  expect((await f.repo.read(actor)).publicationStates[0].status).toBe("active");
  await expect(f.repo.publication(actor,{...publish,action:"withdraw",reason:"  "})).rejects.toMatchObject({status:400});
  const w=await f.repo.publication(actor,{...publish,action:"withdraw",reason:"Correction requise"});expect(w).toMatchObject({status:"withdrawn",reason:"Correction requise"});
  expect((await f.repo.read(actor)).publicationStates[0].status).toBe("withdrawn");
  await expect(f.repo.publication(actor,publish)).rejects.toMatchObject({status:409});
  await expect(f.repo.publication(actor,{...publish,action:"withdraw",reason:"Encore"})).rejects.toMatchObject({status:409});
  expect(f.calls.filter(c=>c.sql.startsWith("insert into app_private.full_mock_subject_publications"))).toHaveLength(1);
  expect(f.calls.filter(c=>c.sql.startsWith("insert into app_private.full_mock_subject_withdrawals"))).toHaveLength(1);
  expect(f.calls.some(c=>/update app_private.full_mock_subject_drafts|update app_private.candidate_full_mock_sessions/.test(c.sql))).toBe(false);
 });
});

describe("SPV expert review and publication guard",()=>{
 const subjectId="test-original-spv",expertAction={...action,subjectId,stage:"expert" as const};
 const approved:MockReviewEntry[]=[{stage:"source",decision:"approved",comment:null,recordedAt:timestamp},{stage:"pedagogical",decision:"approved",comment:null,recordedAt:timestamp}];
 it("only expert_validator with two previous approvals can review SPV expertise, not own content",async()=>{
  for(const role of ["editor","admin","candidate"]){const f=fixture(role,other,1,"external-spv");f.entries.push(...approved);await expect(f.repo.review(actor,expertAction)).rejects.toThrow(/insufficient editorial permissions/);expect(f.entries).toHaveLength(2);}
  const early=fixture("expert_validator",other,1,"external-spv");await expect(early.repo.review(actor,expertAction)).rejects.toMatchObject({status:409});
  const expert=fixture("expert_validator",other,1,"external-spv");expert.entries.push(...approved);expect((await expert.repo.read(actor)).reviewStates[0].reviewableStage).toBe("expert");
  expect((await expert.repo.review(actor,expertAction)).progress).toBe("reviewed");
  const own=fixture("expert_validator",actor,1,"external-spv");own.entries.push(...approved);await expect(own.repo.review(actor,expertAction)).rejects.toMatchObject({status:403});
  const classical=fixture("expert_validator");classical.entries.push(...approved);await expect(classical.repo.review(actor,{...expertAction,subjectId:"test-original"})).rejects.toMatchObject({status:409});
 });
 it("SPV publication fails with only two approvals, succeeds with third qualified fixture",async()=>{
  const f=fixture("admin",other,1,"external-spv");f.entries.push(...approved);const publish={action:"publish",subjectId,version:1,confirmed:true};
  await expect(f.repo.publication(actor,publish)).rejects.toMatchObject({status:409});
  expect(f.calls.some(c=>c.sql.startsWith("insert into app_private.full_mock_subject_publications"))).toBe(false);
  f.entries.push({stage:"expert",decision:"approved",comment:null,recordedAt:timestamp});
  expect((await f.repo.publication(actor,publish)).status).toBe("active");
  expect(f.calls.find(c=>c.sql.startsWith("insert into app_private.full_mock_subject_publications"))?.params).toEqual([subjectId,1,"external-spv",actor]);
 });
});
