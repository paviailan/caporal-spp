import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ decide: vi.fn() }));
vi.mock("@/auth/neon-candidate-program-service", () => ({
  neonCandidateProgramService: { decideProposal: mocks.decide }
}));
import { POST } from "./route";
describe("candidate programme decision API route", () => {
  beforeEach(() => mocks.decide.mockReset());
  it("passes only the proposal decision to the authenticated service", async () => {
    const body = { programId: "30000000-0000-4000-8000-000000000001", decision: "approve" };
    mocks.decide.mockResolvedValue({ status: 200, body: { data: { program: { status: "approved" } } } });
    const response = await POST(new Request("https://example.test/api/candidate/program/decision", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
    expect(response.status).toBe(200);
    expect(mocks.decide).toHaveBeenCalledWith(body);
  });
});
