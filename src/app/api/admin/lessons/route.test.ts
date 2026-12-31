import {describe,it,expect,vi} from "vitest";
const mocks=vi.hoisted(()=>({admin:vi.fn(),mutate:vi.fn()}));
vi.mock("@/auth/neon-candidate-lesson-service",()=>({neonCandidateLessonService:{admin:mocks.admin,mutate:mocks.mutate}}));
import {GET,POST} from "./route";
const endpoint="https://example.test/api/admin/lessons";
describe("admin lesson API",()=>{
 it("never caches unauthorized admin access",async()=>{
  mocks.admin.mockResolvedValue({status:403,body:{error:{message:"forbidden"}}});
  const r=await GET(new Request(endpoint+"?track=external-classic"));
  expect(r.status).toBe(403);expect(r.headers.get("cache-control")).toBe("private, no-store");
 });
 it("requires JSON and forwards explicit decisions, without implicit review",async()=>{
  expect((await POST(new Request(endpoint,{method:"POST",body:"{}"}))).status).toBe(415);
  const a={action:"publish",id:"x"};mocks.mutate.mockResolvedValue({status:409,body:{error:{message:"missing reviews"}}});
  const r=await POST(new Request(endpoint,{method:"POST",body:JSON.stringify(a),headers:{"content-type":"application/json"}}));
  expect(r.status).toBe(409);expect(mocks.mutate).toHaveBeenCalledWith(a);
 });
});
