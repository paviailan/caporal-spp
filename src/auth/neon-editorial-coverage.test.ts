import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { createNeonEditorialAdminService } from "./neon-editorial-admin-service-factory";
const userId="10000000-0000-4000-8000-000000000001";
function fixture(role:string,authenticated=true){
  const calls:{sql:string;params?:unknown[]}[]=[];
  const client={query:vi.fn(async(sql:string,params?:unknown[])=>{
    calls.push({sql,params});
    if(sql.includes("from app_private.user_roles")) return {rows:[{role}]};
    if(sql.includes("filter (where q.status=")) return {rows:[
      {track_id:"external-spv",learning_objective_id:"SPV-SAP-01-OBJ-01",published:0,in_review:2}
    ]};
    if(sql.includes("count(*)::int as total"))return {rows:[{total:42}]};
    if(sql.includes("prompt_preview")) return {rows:[{
      id:"30000000-0000-4000-8000-000000000001",track_id:"external-spv",domain_id:"spv-sap",chapter_id:"SPV-SAP-01",
      learning_objective_id:"SPV-SAP-01-OBJ-01",status:"draft",current_version:1,updated_at:"2026-12-31T08:00:00Z",
      prompt_preview:"Question synthétique",prompt_truncated:true,objective_unpublished:true,
      correct_option_id:"must-not-be-returned",explanation:"private-detail"
    }]};
    return {rows:[]};
  }),release:vi.fn()};
  const pool={connect:vi.fn(async()=>client)} as unknown as Pool;
  return {calls,client,service:createNeonEditorialAdminService(pool,{async getAuthenticatedUserId(){return authenticated?userId:null;}})};
}
describe("admin coverage authorization and aggregation",()=>{
  it("does not query private question coverage for a candidate or unauthenticated caller",async()=>{
    for(const [role,authenticated,status] of [["candidate",true,403],["editor",false,401]] as const){
      const db=fixture(role,authenticated);
      expect((await db.service.listQuestions({track:"external-spv"})).status).toBe(status);
      expect(db.calls.some(call=>call.sql.includes("filter (where q.status="))).toBe(false);
    }
  });
  it.each([
    {track:"external-classic",domainId:"spv-sap"},
    {track:"external-spv",domainId:"spv-fire",chapterId:"SPV-SAP-01"},
    {track:"external-spv",domainId:"spv-sap",chapterId:"SPV-SAP-01",objectiveId:"SPV-SAP-02-OBJ-01"},
    {track:"external-spv",domainId:"spv-sap' or '1'='1"},
    {track:"external-spv",order:"unknown"},
    {track:"external-spv",unpublishedOnly:"yes"},
  ])("rejects inconsistent or unsupported filters before querying content: %j",async input=>{
    const db=fixture("editor");
    expect((await db.service.listQuestions(input)).status).toBe(400);
    expect(db.calls).toEqual([]);
  });
  it("filters and counts the same current-version rows and never returns answer data",async()=>{
    const db=fixture("editor");
    const result=await db.service.listQuestions({track:"external-spv",status:"draft",domainId:"spv-sap",chapterId:"SPV-SAP-01",objectiveId:"SPV-SAP-01-OBJ-01",order:"coverage",unpublishedOnly:"true",limit:1,offset:2});
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({data:{items:[{promptPreview:"Question synthétique…",objectiveUnpublished:true,domainLabel:"Secours d'urgence aux personnes",chapterId:"SPV-SAP-01",objectiveId:"SPV-SAP-01-OBJ-01"}],coverage:[{total:91,pendingOnly:1}]}});
    const list=db.calls.find(call=>call.sql.includes("prompt_preview"))!;
    const count=db.calls.find(call=>call.sql.includes("count(*)::int as total"))!;
    expect(list.params).toEqual(["draft","external-spv","spv-sap","SPV-SAP-01","SPV-SAP-01-OBJ-01",true,"coverage",1,2]);
    expect(count.params).toEqual(list.params?.slice(0,6));
    for(const query of [list.sql,count.sql]){
      expect(query).toContain("v.version=q.current_version");
      expect(query).toContain("p.learning_objective_id=q.learning_objective_id");
      expect(query).toContain("p.status='published'");
      expect(query).not.toContain("correct_option_id");
      expect(query).not.toContain("question_options");
      expect(query).not.toContain("SPV-SAP-01");
    }
    const serialized=JSON.stringify(result.body);
    expect(serialized).not.toContain("must-not-be-returned");
    expect(serialized).not.toContain("private-detail");
    expect(db.calls[0].sql).toContain("repeatable read");
  });
  it("returns current-version coverage for all statuses, independent of filters or offset",async()=>{
    const db=fixture("editor");
    const result=await db.service.listQuestions({track:"external-spv",status:"published",limit:1,offset:10});
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({data:{coverage:[{track:"external-spv",total:91,published:0,pendingOnly:1,missing:90}]}});
    const agg=db.calls.find(call=>call.sql.includes("filter (where q.status="))!;
    expect(agg.params).toEqual(["external-spv"]);
    expect(agg.sql).toContain("v.version=q.current_version");
    expect(agg.sql).not.toContain("offset");
    expect(db.calls.at(-1)?.sql).toBe("commit");
  });
});

describe("private original mock draft access",()=>{
 it.each([["candidate",true,403],["editor",false,401],["unknown",true,403]] as const)(
  "does not return drafts to %s (authenticated=%s)",async(role,authenticated,status)=>{
   const db=fixture(role,authenticated);const result=await db.service.readMockSubjectDrafts();
   expect(result.status).toBe(status);
   expect(JSON.stringify(result.body)).not.toMatch(/correctOptionIds|drafts/);
   expect(db.calls.some(c=>c.sql.includes("full_mock_subject_drafts"))).toBe(false);
   if(!authenticated)expect(db.calls).toEqual([]);
  });
 it.each(["editor","expert_validator","admin"])("returns the private draft to authorized %s",async role=>{
  const db=fixture(role);const result=await db.service.readMockSubjectDrafts();expect(result.status).toBe(200);
  expect(result.body).toMatchObject({data:{drafts:[]}});
  expect(db.calls.some(c=>c.sql.includes("full_mock_subject_drafts"))).toBe(true);
  expect(db.calls.find(c=>c.sql.includes("user_roles"))?.params).toEqual([userId]);
  expect(db.calls.at(-1)?.sql).toBe("commit");
  expect(db.calls.every(c=>!/insert|update|delete/i.test(c.sql))).toBe(true);
 });
});
