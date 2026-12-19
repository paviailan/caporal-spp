import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ review: vi.fn() }));
vi.mock("@/auth/neon-editorial-service", () => ({
  neonEditorialQcmService: { reviewQuestion: mocks.review }
}));

import { POST } from "./route";

describe("POST question review route", () => {
  beforeEach(() => mocks.review.mockReset());

  it("forwards the question ID and review payload", async () => {
    mocks.review.mockResolvedValue({ status: 200, body: { data: { status: "pedagogical-review" } } });
    const response = await POST(
      new Request("https://example.test/api/admin/questions/q1/reviews", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ stage: "source", decision: "approved" })
      }),
      { params: Promise.resolve({ questionId: "q1" }) }
    );
    expect(mocks.review).toHaveBeenCalledWith({ questionId: "q1", body: { stage: "source", decision: "approved" } });
    expect(response.status).toBe(200);
  });

  it("rejects malformed JSON before calling the service", async () => {
    const response = await POST(
      new Request("https://example.test/api/admin/questions/q1/reviews", { method: "POST", body: "{" }),
      { params: Promise.resolve({ questionId: "q1" }) }
    );
    expect(response.status).toBe(400);
    expect(mocks.review).not.toHaveBeenCalled();
  });
});
