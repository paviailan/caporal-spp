import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ publish: vi.fn() }));
vi.mock("@/auth/neon-editorial-service", () => ({
  neonEditorialQcmService: { publishQuestion: mocks.publish }
}));

import { POST } from "./route";

describe("POST question publication route", () => {
  beforeEach(() => mocks.publish.mockReset());

  it("forwards the question ID to the server-authorized service", async () => {
    mocks.publish.mockResolvedValue({ status: 200, body: { data: { status: "published" } } });
    const response = await POST(
      new Request("https://example.test/api/admin/questions/q1/publish", { method: "POST" }),
      { params: Promise.resolve({ questionId: "q1" }) }
    );
    expect(mocks.publish).toHaveBeenCalledWith({ questionId: "q1" });
    expect(response.status).toBe(200);
  });
});
