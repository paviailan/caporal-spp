import { describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({get:vi.fn(),post:vi.fn()}));
vi.mock("@/auth/neon-candidate-timed-practice-service",()=>({neonCandidateTimedPracticeService:{getWorkspace:mocks.get,performAction:mocks.post}}));
import { GET, POST } from "./route";
const endpoint="https://example.test/api/candidate/timed-practice";
describe("timed practice API",()=>{
  it("uses the service and private no-store",async()=>{
    mocks.get.mockResolvedValue({status:401,body:{error:{message:"login"}}});
    const response=await GET(new Request(endpoint));
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("rejects cross-origin simple content types and malformed JSON",async()=>{
    expect((await POST(new Request(endpoint,{method:"POST",body:"{}"}))).status).toBe(415);
    expect((await POST(new Request(endpoint,{method:"POST",body:"{",headers:{"content-type":"application/json"}}))).status).toBe(400);
    expect(mocks.post).not.toHaveBeenCalled();
  });
  it("forwards the JSON action and private service response",async()=>{
    mocks.post.mockResolvedValue({status:409,body:{error:{message:"not enough"}}});
    const action={action:"start",subject:"specialty"};
    const r=await POST(new Request(endpoint,{method:"POST",body:JSON.stringify(action),headers:{"content-type":"application/json; charset=utf-8"}}));
    expect(r.status).toBe(409);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.post).toHaveBeenCalledWith(action);
  });
});
