import { Pool } from "pg";
import { parseAuthEnvironment } from "./environment";
import { createBetterAuth } from "./create-auth";

const environment = parseAuthEnvironment(process.env);

type AuthGlobal = typeof globalThis & {
  caporalSppAuthPool?: Pool;
};

const globalForAuth = globalThis as AuthGlobal;

const pool = globalForAuth.caporalSppAuthPool ?? new Pool({
  connectionString: environment.databaseUrl,
  max: 5,
  connectionTimeoutMillis: 5_000,
  idleTimeoutMillis: 10_000
});

if (process.env.NODE_ENV !== "production") {
  globalForAuth.caporalSppAuthPool = pool;
}

/** Shared server-only PostgreSQL pool for Better Auth and application repositories. */
export const authPool = pool;

/**
 * Server-only Better Auth instance.
 * The application pool uses Neon's pooled endpoint. Schema changes must use
 * DIRECT_URL through a separate migration process, never this pool.
 */
export const auth = createBetterAuth(pool, {
  baseURL: environment.betterAuthUrl,
  secret: environment.betterAuthSecret,
  schemaName: "auth"
});
