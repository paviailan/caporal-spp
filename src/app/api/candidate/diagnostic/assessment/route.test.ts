import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getDiagnostic: vi.fn(), performAction: vi.fn() }));
vi.mock("@/auth/request-runtime", () => ({ getRequestServices: async () => ({ candidateObjectiveDiagnosticService: mocks }) }));
import { GET, POST } from "./route";
const url = "https://example.test/api/candidate/diagnostic/assessment";
describe("objective diagnostic route", () => {
  it("does not cache authenticated diagnostic payloads", async () => {
    mocks.getDiagnostic.mockResolvedValue({ status:200, body:{data:null} });
    const res = await GET(new Request(url));
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({data:null});
  });
  it("rejects malformed JSON and forwards validated action errors", async () => {
    const invalid = await POST(new Request(url,{method:"POST",body:"{"}));
    expect(invalid.status).toBe(400);
    mocks.performAction.mockResolvedValue({status:409,body:{error:{code:"conflict"}}});
    const result = await POST(new Request(url,{method:"POST",body:JSON.stringify({action:"start"})}));
    expect(result.status).toBe(409);
    expect(mocks.performAction).toHaveBeenCalledWith({action:"start"});
  });
});
