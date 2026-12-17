import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ approve: vi.fn() }));
vi.mock("@/auth/request-runtime", () => ({
  getRequestServices: vi.fn(async () => ({ candidateProgramProposalService: { approveProposal: mocks.approve } }))
}));
import { POST } from "./route";
describe("candidate programme approval route", () => {
  it("passes the route proposal ID to the owner-scoped service", async () => {
    mocks.approve.mockResolvedValue({ status: 200, body: { data: { status: "approved" } } });
    const response = await POST(
      new Request("https://example.test/api/candidate/program/proposal/approve", { method: "POST" }),
      { params: Promise.resolve({ proposalId: "20000000-0000-4000-8000-000000000001" }) }
    );
    expect(response.status).toBe(200);
    expect(mocks.approve).toHaveBeenCalledWith("20000000-0000-4000-8000-000000000001");
  });
});
