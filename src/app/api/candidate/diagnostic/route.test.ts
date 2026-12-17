import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ getRequestServices: vi.fn(), startSession: vi.fn(), getActiveSession: vi.fn() }));
vi.mock("@/auth/request-runtime", () => ({ getRequestServices: mocks.getRequestServices }));
import { GET, POST } from "./route";
describe("/api/candidate/diagnostic", () => {
  beforeEach(() => vi.clearAllMocks());
  it("returns the authenticated candidate's active session", async () => {
    mocks.getActiveSession.mockResolvedValue({ status: 200, body: { data: { id: "session" } } });
    mocks.getRequestServices.mockResolvedValue({ candidateDiagnosticSessionService: { getActiveSession: mocks.getActiveSession } });
    const response = await GET(new Request("https://caporal.test/api/candidate/diagnostic"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { id: "session" } });
  });
  it("starts a diagnostic using only the requested track", async () => {
    mocks.startSession.mockResolvedValue({ status: 201, body: { data: { id: "session" } } });
    mocks.getRequestServices.mockResolvedValue({ candidateDiagnosticSessionService: { startSession: mocks.startSession } });
    const response = await POST(new Request("https://caporal.test/api/candidate/diagnostic", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ track: "external-classic" })
    }));
    expect(response.status).toBe(201);
    expect(mocks.startSession).toHaveBeenCalledWith("external-classic");
  });
  it("rejects malformed JSON without invoking the service", async () => {
    const response = await POST(new Request("https://caporal.test/api/candidate/diagnostic", {
      method: "POST", headers: { "content-type": "application/json" }, body: "{"
    }));
    expect(response.status).toBe(400);
    expect(mocks.getRequestServices).not.toHaveBeenCalled();
  });
});
