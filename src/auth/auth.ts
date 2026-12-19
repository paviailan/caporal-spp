import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { PostgresDialect } from "kysely";
import { Pool } from "pg";
import { parseAuthEnvironment } from "./environment";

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

/**
 * Server-only Better Auth instance.
 *
 * The database pool uses Neon's transaction-mode pooler. Schema changes must
 * use DIRECT_URL through a separate migration process, never this pool.
 */
export const auth = betterAuth({
  database: {
    dialect: new PostgresDialect({ pool }),
    type: "postgres",
    schemaName: "auth"
  },
  advanced: {
    database: {
      generateId: "uuid"
    }
  },
  baseURL: environment.betterAuthUrl,
  secret: environment.betterAuthSecret,
  emailAndPassword: {
    enabled: true
  },
  plugins: [nextCookies()]
});
