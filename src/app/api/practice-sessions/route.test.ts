import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock("@/auth/neon-candidate-service", () => ({
  neonCandidateQcmService: { startSession: mocks.start }
}));

import { POST } from "./route";

describe("POST practice sessions route", () => {
  beforeEach(() => mocks.start.mockReset());

  it("rejects malformed JSON before calling the service", async () => {
    const response = await POST(new Request("https://example.test/api/practice-sessions", {
      method: "POST", body: "{invalid", headers: { "content-type": "application/json" }
    }));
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
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ data: { id: "session-id" } });
    expect(mocks.start).toHaveBeenCalledWith({ body });
  });
});
