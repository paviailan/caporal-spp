import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ resolve: vi.fn() }));
vi.mock("@/auth/neon-editorial-service", () => ({
  neonEditorialQcmService: { resolveReport: mocks.resolve }
}));

import { POST } from "./route";

describe("POST question report resolution route", () => {
  beforeEach(() => mocks.resolve.mockReset());

  it("rejects malformed JSON before invoking the service", async () => {
    const response = await POST(
      new Request("https://example.test/api/admin/question-reports/123/resolve", {
        method: "POST", body: "{invalid", headers: { "content-type": "application/json" }
      }),
      { params: Promise.resolve({ reportId: "123" }) }
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "invalid_json" } });
    expect(mocks.resolve).not.toHaveBeenCalled();
  });

  it("passes the parsed body to the Neon service and preserves the response", async () => {
    const body = { decision: "rejected", adminComment: "Hors sujet" };
    mocks.resolve.mockResolvedValue({
      status: 200, body: { data: { status: "resolved" } }
    });
    const response = await POST(
      new Request("https://example.test/api/admin/question-reports/123/resolve", {
        method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" }
      }),
      { params: Promise.resolve({ reportId: "123" }) }
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { status: "resolved" } });
    expect(mocks.resolve).toHaveBeenCalledWith({ reportId: "123", body });
  });
});
