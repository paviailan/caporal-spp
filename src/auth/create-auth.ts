import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { PostgresDialect } from "kysely";
import type { Pool } from "pg";

export interface BetterAuthConfiguration {
  readonly baseURL: string;
  readonly secret: string;
  readonly schemaName?: string;
}

/** Builds Better Auth against an injected pool for runtime and integration tests. */
export function createBetterAuth(pool: Pool, configuration: BetterAuthConfiguration) {
  return betterAuth({
    database: {
      dialect: new PostgresDialect({ pool }),
      type: "postgres",
      schemaName: configuration.schemaName ?? "auth"
    },
    advanced: { database: { generateId: "uuid" } },
    baseURL: configuration.baseURL,
    secret: configuration.secret,
    emailAndPassword: { enabled: true },
    plugins: [nextCookies()]
  });
}
