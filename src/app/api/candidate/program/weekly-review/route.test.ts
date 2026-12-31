import { describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({getWeeklyReview:vi.fn()}));
vi.mock("@/auth/neon-candidate-program-service",()=>({neonCandidateProgramService:{getWeeklyReview:mocks.getWeeklyReview}}));
import { GET } from "./route";
describe("weekly review route",()=>{
  it("returns authenticated service result with no caching",async()=>{
    mocks.getWeeklyReview.mockResolvedValue({status:200,body:{data:{suggestions:[]}}});
    const result=await GET(new Request("https://example.test/api/candidate/program/weekly-review"));
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(await result.json()).toEqual({data:{suggestions:[]}});
    expect(mocks.getWeeklyReview).toHaveBeenCalledOnce();
  });
});
