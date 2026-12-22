import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getRequestServices: vi.fn(), getReadiness: vi.fn() }));
vi.mock("@/auth/request-runtime", () => ({ getRequestServices: mocks.getRequestServices }));
import { GET } from "./route";
describe("GET /api/candidate/diagnostic/readiness", () => {
  beforeEach(() => vi.clearAllMocks());
  it("passes the requested track to the authenticated diagnostic service", async () => {
    const data = {
      ready: false,
      objectiveBlueprint: {
        ready: false,
        totalObjectives: 2,
        readyObjectives: 1,
        blockingObjectiveIds: ["MATH-01-OBJ-02"]
      }
    };
    mocks.getReadiness.mockResolvedValue({ status: 200, body: { data } });
    mocks.getRequestServices.mockResolvedValue({ candidateDiagnosticReadinessService: { getReadiness: mocks.getReadiness } });
    const response = await GET(new Request("https://caporal.test/api/candidate/diagnostic/readiness?track=external-spv"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data });
    expect(mocks.getReadiness).toHaveBeenCalledWith("external-spv");
  });
  it("returns the service authentication failure without leaking data", async () => {
    mocks.getReadiness.mockResolvedValue({ status: 401, body: { error: { code: "unauthenticated", message: "Connectez-vous." } } });
    mocks.getRequestServices.mockResolvedValue({ candidateDiagnosticReadinessService: { getReadiness: mocks.getReadiness } });
    const response = await GET(new Request("https://caporal.test/api/candidate/diagnostic/readiness?track=external-classic"));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "unauthenticated" } });
  });
});
