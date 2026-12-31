import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ start: vi.fn(), list: vi.fn() }));
vi.mock("@/auth/neon-candidate-service", () => ({
  neonCandidateQcmService: { startSession: mocks.start, listSessions: mocks.list },
  neonCandidateAccountService: { getOnboarding: vi.fn(), completeOnboarding: vi.fn() }
}));

import { GET, POST } from "./route";

describe("practice sessions routes", () => {
  beforeEach(() => { mocks.start.mockReset(); mocks.list.mockReset(); });

  it("lists only the track requested by the caller, with ownership enforced by the service", async () => {
    mocks.list.mockResolvedValue({ status: 200, body: { data: [] } });
    const response = await GET(new Request("https://example.test/api/practice-sessions?track=external-spv"));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.status).toBe(200);
    expect(mocks.list).toHaveBeenCalledWith({ track: "external-spv" });
  });

  it("rejects malformed JSON before calling the service", async () => {
    const response = await POST(new Request("https://example.test/api/practice-sessions", {
      method: "POST", body: "{invalid", headers: { "content-type": "application/json" }
    }));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_json" } });
    expect(mocks.start).not.toHaveBeenCalled();
  });

  it("passes the body to the authenticated service and preserves its status", async () => {
    const body = { track: "external-classic" };
    mocks.start.mockResolvedValue({ status: 201, body: { data: { id: "session-id" } } });
    const response = await POST(new Request("https://example.test/api/practice-sessions", {
      method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" }
    }));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ data: { id: "session-id" } });
    expect(mocks.start).toHaveBeenCalledWith({ body });
  });
});
