import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getAccess: vi.fn() }));
vi.mock("@/auth/neon-editorial-admin-service", () => ({
  neonEditorialAdminService: { getAccess: mocks.getAccess }
}));

import { GET } from "./route";

describe("GET editorial access route", () => {
  beforeEach(() => mocks.getAccess.mockReset());

  it("returns server-resolved access data", async () => {
    mocks.getAccess.mockResolvedValue({ status: 200, body: { data: { roles: ["editor"], canRead: true } } });
    const response = await GET(new Request("https://example.test/api/admin/access"));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ data: { roles: ["editor"], canRead: true } });
  });

  it("preserves unauthenticated responses", async () => {
    mocks.getAccess.mockResolvedValue({ status: 401, body: { error: { code: "unauthenticated" } } });
    expect((await GET(new Request("https://example.test/api/admin/access"))).status).toBe(401);
  });
});
