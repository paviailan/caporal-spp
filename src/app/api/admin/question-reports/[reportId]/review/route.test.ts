import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ move: vi.fn() }));
vi.mock("@/auth/neon-editorial-service", () => ({
  neonEditorialQcmService: { moveReportIntoReview: mocks.move }
}));

import { POST } from "./route";

describe("POST question report review route", () => {
  beforeEach(() => mocks.move.mockReset());

  it("passes the route report ID to the server service and preserves its status", async () => {
    mocks.move.mockResolvedValue({
      status: 403,
      body: { error: { code: "forbidden", message: "Accès refusé." } }
    });
    const response = await POST(
      new Request("https://example.test/api/admin/question-reports/123/review", { method: "POST" }),
      { params: Promise.resolve({ reportId: "123" }) }
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "forbidden" } });
    expect(mocks.move).toHaveBeenCalledWith({ reportId: "123" });
  });
});
