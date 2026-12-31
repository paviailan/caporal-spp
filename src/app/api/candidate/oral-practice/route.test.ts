import {describe,it,expect,vi} from "vitest";
const mocks=vi.hoisted(()=>({get:vi.fn(),post:vi.fn()}));
vi.mock("@/auth/neon-candidate-oral-practice-service",()=>({neonCandidateOralPracticeService:{getWorkspace:mocks.get,performAction:mocks.post}}));
import {GET,POST} from "./route";
const endpoint="https://example.test/api/candidate/oral-practice";
describe("oral practice route",()=>{
 it("returns private no-store with authentication failure",async()=>{
  mocks.get.mockResolvedValue({status:401,body:{error:{message:"login"}}});
  const r=await GET(new Request(endpoint));expect(r.status).toBe(401);expect(r.headers.get("cache-control")).toBe("private, no-store");
 });
 it("rejects malformed or non-JSON input and forwards valid actions",async()=>{
  expect((await POST(new Request(endpoint,{method:"POST",body:"{}"}))).status).toBe(415);
  expect((await POST(new Request(endpoint,{method:"POST",body:"{",headers:{"content-type":"application/json"}}))).status).toBe(400);
  expect(mocks.post).not.toHaveBeenCalled();
  const action={action:"start",topicId:"motivation"};mocks.post.mockResolvedValue({status:200,body:{data:{current:null}}});
  const r=await POST(new Request(endpoint,{method:"POST",body:JSON.stringify(action),headers:{"content-type":"application/json"}}));
  expect(r.status).toBe(200);expect(mocks.post).toHaveBeenCalledWith(action);
 });
});
