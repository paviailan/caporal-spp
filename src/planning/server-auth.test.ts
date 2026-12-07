import { describe, expect, it, vi } from "vitest";
import {
  AuthenticationContractError,
  createServerAuthContext,
  isAuthenticatedUserId,
  type ServerAuthProvider
} from "./server-auth";

const USER_ID = "a8f4c2d1-7b6e-4c3a-9d2f-1e5b7a9c3d4f";

describe("provider-neutral server authentication contract", () => {
  it("accepts canonical UUID user IDs", () => {
    expect(isAuthenticatedUserId(USER_ID)).toBe(true);
    expect(isAuthenticatedUserId(USER_ID.toUpperCase())).toBe(true);
  });

  it.each([
    null,
    undefined,
    "",
    " user-id ",
    "not-a-uuid",
    "a8f4c2d1-7b6e-4c3a-9d2f-1e5b7a9c3d4",
    42
  ])("rejects invalid identity %s", value => {
    expect(isAuthenticatedUserId(value)).toBe(false);
  });

  it("returns null for an unauthenticated request", async () => {
    const provider: ServerAuthProvider = { getAuthenticatedUserId: vi.fn().mockResolvedValue(null) };
    await expect(createServerAuthContext(provider)).resolves.toBeNull();
    expect(provider.getAuthenticatedUserId).toHaveBeenCalledOnce();
  });

  it("creates a frozen context from the provider identity", async () => {
    const provider: ServerAuthProvider = {
      getAuthenticatedUserId: vi.fn().mockResolvedValue(USER_ID.toUpperCase())
    };
    const context = await createServerAuthContext(provider);
    expect(context).toEqual({ userId: USER_ID });
    expect(Object.isFrozen(context)).toBe(true);
  });

  it("fails closed when a provider returns a non-UUID identity", async () => {
    const provider: ServerAuthProvider = {
      getAuthenticatedUserId: vi.fn().mockResolvedValue("attacker-controlled-id")
    };
    await expect(createServerAuthContext(provider)).rejects.toBeInstanceOf(AuthenticationContractError);
  });

  it("does not accept roles from the authentication provider contract", () => {
    const provider: ServerAuthProvider = {
      getAuthenticatedUserId: vi.fn().mockResolvedValue(USER_ID)
    };
    expect(Object.keys(provider)).toEqual(["getAuthenticatedUserId"]);
  });
});
