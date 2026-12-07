import { headers } from "next/headers";
import type { ServerAuthProvider } from "../planning/server-auth";

/**
 * Structural subset of Better Auth's server API.
 * Keeping this adapter structural avoids leaking Better Auth types into
 * application services and makes the session boundary straightforward to test.
 */
export interface BetterAuthServerApi {
  api: {
    getSession(input: { headers: Headers }): Promise<unknown>;
  };
}

export type RequestHeadersProvider = () => Promise<Headers>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Creates a provider that reads the current Next.js request headers and asks
 * Better Auth to validate the session server-side.
 *
 * The returned identity is still validated as a UUID by createServerAuthContext.
 * No user ID, role, cookie or token is accepted from a caller-supplied payload.
 */
export function createBetterAuthServerAuthProvider(
  betterAuth: BetterAuthServerApi,
  getRequestHeaders: RequestHeadersProvider = async () => await headers()
): ServerAuthProvider {
  return {
    async getAuthenticatedUserId(): Promise<string | null> {
      const requestHeaders = await getRequestHeaders();
      const session = await betterAuth.api.getSession({ headers: requestHeaders });
      if (session === null) return null;
      if (!isRecord(session) || !isRecord(session.user)) {
        throw new Error("Better Auth returned an invalid session payload");
      }
      const userId = session.user.id;
      if (typeof userId !== "string") {
        throw new Error("Better Auth session does not contain a user ID");
      }
      return userId;
    }
  };
}
