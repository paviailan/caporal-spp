import {describe,it,expect,vi} from "vitest";
const mocks=vi.hoisted(()=>({get:vi.fn(),post:vi.fn()}));
vi.mock("@/auth/neon-candidate-physical-practice-service",()=>({neonCandidatePhysicalPracticeService:{getWorkspace:mocks.get,performAction:mocks.post}}));
import {GET,POST} from "./route";
const endpoint="https://example.test/api/candidate/physical-practice";
describe("physical route",()=>{
 it("returns private no-store with authentication failure",async()=>{
  mocks.get.mockResolvedValue({status:401,body:{error:{message:"login"}}});
  const r=await GET(new Request(endpoint));expect(r.status).toBe(401);expect(r.headers.get("cache-control")).toBe("private, no-store");
 });
 it("requires JSON and sends the exact action",async()=>{
  expect((await POST(new Request(endpoint,{method:"POST",body:"{}"}))).status).toBe(415);
  expect((await POST(new Request(endpoint,{method:"POST",body:"{",headers:{"content-type":"application/json"}}))).status).toBe(400);
  const a={action:"set-enabled",enabled:false};mocks.post.mockResolvedValue({status:409,body:{error:{message:"stale"}}});
  const r=await POST(new Request(endpoint,{method:"POST",body:JSON.stringify(a),headers:{"content-type":"application/json"}}));
  expect(r.status).toBe(409);expect(r.headers.get("cache-control")).toBe("private, no-store");expect(mocks.post).toHaveBeenCalledWith(a);
 });
});
