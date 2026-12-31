import {describe,it,expect,vi} from "vitest";
const mocks=vi.hoisted(()=>({candidate:vi.fn()}));
vi.mock("@/auth/neon-candidate-lesson-service",()=>({neonCandidateLessonService:{candidate:mocks.candidate}}));
import {GET} from "./route";
describe("candidate lesson API",()=>{
 it("returns private/no-store and forwards only the authenticated service query",async()=>{
  mocks.candidate.mockResolvedValue({status:200,body:{data:{selected:{lesson:null}}}});
  const r=await GET(new Request("https://example.test/api/candidate/lessons?chapter=TEXT-01"));
  expect(r.status).toBe(200);expect(r.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.candidate).toHaveBeenCalledWith(new URLSearchParams("chapter=TEXT-01"));
 });
});
