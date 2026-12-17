import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ get: vi.fn(), generate: vi.fn() }));
vi.mock("@/auth/request-runtime", () => ({
  getRequestServices: vi.fn(async () => ({ candidateProgramProposalService: {
    getLatestProposal: mocks.get, generateProposal: mocks.generate
  } }))
}));
import { GET, POST } from "./route";
describe("candidate programme proposal routes", () => {
  beforeEach(() => { mocks.get.mockReset(); mocks.generate.mockReset(); });
  it("returns the authenticated candidate's latest proposal", async () => {
    mocks.get.mockResolvedValue({ status: 200, body: { data: { id: "proposal" } } });
    const response = await GET(new Request("https://example.test/api/candidate/program"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { id: "proposal" } });
  });
  it("generates a proposal without accepting candidate identity from the request", async () => {
    mocks.generate.mockResolvedValue({ status: 201, body: { data: { id: "proposal", status: "pending_approval" } } });
    const response = await POST(new Request("https://example.test/api/candidate/program", { method: "POST" }));
    expect(response.status).toBe(201);
    expect(mocks.generate).toHaveBeenCalledOnce();
  });
});
