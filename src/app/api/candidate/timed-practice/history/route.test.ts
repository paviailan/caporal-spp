import { describe,it,expect,vi } from "vitest";
const mocks=vi.hoisted(()=>({getHistory:vi.fn()}));
vi.mock("@/auth/neon-candidate-timed-practice-service",()=>({neonCandidateTimedPracticeService:{getHistory:mocks.getHistory}}));
import { GET } from "./route";
describe("history route",()=>{
  it("passes the exact query to the authenticated service and returns no-store",async()=>{
    mocks.getHistory.mockResolvedValue({status:404,body:{error:{message:"not found"}}});
    const response=await GET(new Request("https://example.test/api/candidate/timed-practice/history?sessionId=missing"));
    expect(mocks.getHistory).toHaveBeenCalledWith(new URLSearchParams("sessionId=missing"));
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
