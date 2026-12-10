import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listQuestions: vi.fn() }));
vi.mock("@/auth/neon-editorial-admin-service", () => ({
  neonEditorialAdminService: { listQuestions: mocks.listQuestions }
}));

import { GET } from "./route";

describe("GET editorial questions route", () => {
  beforeEach(() => mocks.listQuestions.mockReset());

  it("forwards queue filters", async () => {
    mocks.listQuestions.mockResolvedValue({ status: 200, body: { data: { items: [], total: 0, limit: 10, offset: 0 } } });
    const response = await GET(new Request("https://example.test/api/admin/questions?status=source-check&track=external-spv&limit=10"));
    expect(mocks.listQuestions).toHaveBeenCalledWith({ status: "source-check", track: "external-spv", limit: "10", offset: undefined });
    expect(response.status).toBe(200);
  });
});
