/**
 * Provider-neutral server authentication contract.
 *
 * The provider implementation (Better Auth in the planned Neon architecture)
 * must validate the server-side session before returning an identity.
 * This module deliberately knows nothing about cookies, JWTs, HTTP headers,
 * Better Auth, Supabase, or database credentials.
 */

export type AuthenticatedUserId = string & { readonly __brand: "AuthenticatedUserId" };

export interface ServerAuthProvider {
  /**
   * Returns the stable application user UUID from a validated server session.
   * Must return null when no valid session exists.
   *
   * Implementations must never derive identity from request bodies, query
   * parameters, client-side profile data, or unverified token claims.
   */
  getAuthenticatedUserId(): Promise<string | null>;
}

export interface ServerAuthContext {
  readonly userId: AuthenticatedUserId;
}

export class AuthenticationContractError extends Error {
  constructor(message = "A valid authenticated user session is required") {
    super(message);
    this.name = "AuthenticationContractError";
  }
}

/** Strict UUID contract shared by Better Auth, PostgreSQL and application tables. */
export function isAuthenticatedUserId(value: unknown): value is AuthenticatedUserId {
  return typeof value === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

/**
 * Creates a trusted application context only from the server auth provider.
 * Roles are intentionally excluded: they must be loaded separately from the
 * server-side role repository for each privileged operation.
 */
export async function createServerAuthContext(
  provider: ServerAuthProvider
): Promise<ServerAuthContext | null> {
  const userId = await provider.getAuthenticatedUserId();
  if (userId === null) return null;
  if (!isAuthenticatedUserId(userId)) {
    throw new AuthenticationContractError("The authentication provider returned an invalid user ID");
  }
  return Object.freeze({ userId: userId.toLowerCase() as AuthenticatedUserId });
}
