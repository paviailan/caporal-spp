import { describe, expect, it, vi } from "vitest";
import {
  createBetterAuthServerAuthProvider,
  type BetterAuthServerApi
} from "./better-auth-provider";

const USER_ID = "a8f4c2d1-7b6e-4c3a-9d2f-1e5b7a9c3d4f";

function headers() {
  return new Headers({ cookie: "better-auth.session_token=test-session" });
}

describe("Better Auth server session adapter", () => {
  it("asks Better Auth to validate the current request headers", async () => {
    const getSession = vi.fn().mockResolvedValue({ user: { id: USER_ID } });
    const auth = { api: { getSession } } satisfies BetterAuthServerApi;
    const requestHeaders = headers();
    const provider = createBetterAuthServerAuthProvider(auth, async () => requestHeaders);

    await expect(provider.getAuthenticatedUserId()).resolves.toBe(USER_ID);
    expect(getSession).toHaveBeenCalledOnce();
    expect(getSession).toHaveBeenCalledWith({ headers: requestHeaders });
  });

  it("returns null when Better Auth reports no active session", async () => {
    const auth = { api: { getSession: vi.fn().mockResolvedValue(null) } } satisfies BetterAuthServerApi;
    const provider = createBetterAuthServerAuthProvider(auth, async () => headers());
    await expect(provider.getAuthenticatedUserId()).resolves.toBeNull();
  });

  it("does not accept an ID from request data when the session is absent", async () => {
    const getSession = vi.fn().mockResolvedValue(null);
    const auth = { api: { getSession } } satisfies BetterAuthServerApi;
    const provider = createBetterAuthServerAuthProvider(auth, async () => headers());
    await expect(provider.getAuthenticatedUserId()).resolves.toBeNull();
    expect(getSession).toHaveBeenCalledOnce();
  });

  it.each([
    {},
    { user: null },
    { user: {} },
    { user: { id: 42 } },
    "not-a-session"
  ])("rejects malformed Better Auth session payloads", async session => {
    const auth = { api: { getSession: vi.fn().mockResolvedValue(session) } } satisfies BetterAuthServerApi;
    const provider = createBetterAuthServerAuthProvider(auth, async () => headers());
    await expect(provider.getAuthenticatedUserId()).rejects.toThrow();
  });

  it("propagates Better Auth failures instead of treating them as anonymous", async () => {
    const auth = {
      api: { getSession: vi.fn().mockRejectedValue(new Error("database unavailable")) }
    } satisfies BetterAuthServerApi;
    const provider = createBetterAuthServerAuthProvider(auth, async () => headers());
    await expect(provider.getAuthenticatedUserId()).rejects.toThrow("database unavailable");
  });
});
