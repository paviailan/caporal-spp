import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("@/auth/request-runtime", () => ({
  getRequestServices: vi.fn(async () => ({
    candidateProgramService: { updateSessionStatus: mocks.update }
  }))
}));

import { POST } from "./route";

describe("candidate programme session status API route", () => {
  beforeEach(() => mocks.update.mockReset());

  it("rejects malformed JSON without calling the service", async () => {
    const response = await POST(new Request("https://example.test/api/candidate/program/session-status", {
      method: "POST",
      body: "{",
      headers: { "content-type": "application/json" }
    }));
    expect(response.status).toBe(400);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("passes the session status to the candidate-scoped service", async () => {
    const body = {
      programId: "30000000-0000-4000-8000-000000000001",
      sessionId: "SESSION-1",
      status: "completed"
    };
    mocks.update.mockResolvedValue({
      status: 200,
      body: { data: { sessionState: { sessionId: "SESSION-1", status: "completed" } } }
    });
    const response = await POST(new Request("https://example.test/api/candidate/program/session-status", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "content-type": "application/json" }
    }));
    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(body);
  });
});
