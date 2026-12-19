import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/auth/neon-editorial-service", () => ({
  neonEditorialQcmService: { listReports: mocks.list }
}));

import { GET } from "./route";

describe("GET question report queue route", () => {
  beforeEach(() => mocks.list.mockReset());

  it("forwards supported query parameters and preserves the service response", async () => {
    mocks.list.mockResolvedValue({
      status: 200,
      body: { data: { items: [], total: 0, limit: 10, offset: 20 } }
    });
    const response = await GET(new Request("https://example.test/api/admin/question-reports?status=open&limit=10&offset=20"));
    expect(mocks.list).toHaveBeenCalledWith({ status: "open", limit: "10", offset: "20" });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ data: { total: 0, limit: 10, offset: 20 } });
  });

  it("passes omitted filters as undefined", async () => {
    mocks.list.mockResolvedValue({ status: 401, body: { error: { code: "unauthenticated", message: "Connexion requise." } } });
    const response = await GET(new Request("https://example.test/api/admin/question-reports"));
    expect(mocks.list).toHaveBeenCalledWith({ status: undefined, limit: undefined, offset: undefined });
    expect(response.status).toBe(401);
  });
});
