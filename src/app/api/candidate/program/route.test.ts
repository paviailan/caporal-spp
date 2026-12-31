import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/auth/neon-candidate-program-service", () => ({
  neonCandidateProgramService: { getProgram: mocks.get }
}));
import { GET } from "./route";
describe("candidate programme API route", () => {
  beforeEach(() => mocks.get.mockReset());
  it("returns the candidate-owned current and proposed programmes", async () => {
    mocks.get.mockResolvedValue({ status: 200, body: { data: { proposed: null, approved: null } } });
    const response = await GET(new Request("https://example.test/api/candidate/program"));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { proposed: null, approved: null } });
  });
});
