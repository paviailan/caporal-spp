import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("@/auth/neon-candidate-program-service", () => ({
  neonCandidateProgramService: { generateProposal: mocks.generate }
}));
import { POST } from "./route";
describe("generate candidate programme API route", () => {
  beforeEach(() => mocks.generate.mockReset());
  it("rejects malformed JSON without calling the service", async () => {
    const response = await POST(new Request("https://example.test/api/candidate/program/generate", { method: "POST", body: "{", headers: { "content-type": "application/json" } }));
    expect(response.status).toBe(400);
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("passes the candidate date request to the authenticated service", async () => {
    const body = { targetExamDate: "2027-06-20" };
    mocks.generate.mockResolvedValue({ status: 201, body: { data: { program: { status: "proposed" } } } });
    const response = await POST(new Request("https://example.test/api/candidate/program/generate", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
    expect(response.status).toBe(201);
    expect(mocks.generate).toHaveBeenCalledWith(body);
  });
});
