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
