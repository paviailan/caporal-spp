import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn() }));
vi.mock("@/auth/neon-candidate-diagnostic-service", () => ({
  neonCandidateObjectiveDiagnosticService: {},
  neonCandidateDiagnosticReadinessService: { getReadiness: vi.fn() },
  neonCandidateDiagnosticService: { getDiagnostic: mocks.get, saveDiagnostic: mocks.save }
}));
import { GET, POST } from "./route";
describe("candidate diagnostic API routes", () => {
  beforeEach(() => { mocks.get.mockReset(); mocks.save.mockReset(); });
  it("returns the authenticated diagnostic blueprint", async () => {
    mocks.get.mockResolvedValue({ status: 200, body: { data: { track: "external-classic" } } });
    const response = await GET(new Request("https://example.test/api/candidate/diagnostic"));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { track: "external-classic" } });
    expect(mocks.get).toHaveBeenCalledOnce();
  });
  it("rejects malformed JSON without calling the service", async () => {
    const response = await POST(new Request("https://example.test/api/candidate/diagnostic", { method: "POST", body: "{", headers: { "content-type": "application/json" } }));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("passes the response set and completion intent to the service", async () => {
    const body = { complete: false, responses: [{ chapterId: "MATH-01", level: "beginner" }] };
    mocks.save.mockResolvedValue({ status: 200, body: { data: { responses: body.responses } } });
    const response = await POST(new Request("https://example.test/api/candidate/diagnostic", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.status).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith(body);
  });
});
