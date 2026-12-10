import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getQuestion: vi.fn() }));
vi.mock("@/auth/neon-editorial-admin-service", () => ({
  neonEditorialAdminService: { getQuestion: mocks.getQuestion }
}));

import { GET } from "./route";

describe("GET editorial question detail route", () => {
  beforeEach(() => mocks.getQuestion.mockReset());

  it("passes the route question ID to the server service", async () => {
    mocks.getQuestion.mockResolvedValue({ status: 200, body: { data: { question: { id: "q" } } } });
    const response = await GET(new Request("https://example.test"), { params: Promise.resolve({ questionId: "q" }) });
    expect(mocks.getQuestion).toHaveBeenCalledWith("q");
    expect(response.status).toBe(200);
  });
});
