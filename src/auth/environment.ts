export interface AuthEnvironment {
  readonly databaseUrl: string;
  readonly betterAuthSecret: string;
  readonly betterAuthUrl: string;
}

export interface MigrationEnvironment {
  readonly directUrl: string;
}

export type RuntimeEnvironment = Record<string, string | undefined>;

export class AuthEnvironmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthEnvironmentError";
  }
}

function parsePostgresUrl(value: string | undefined, name: string): URL {
  if (!value) throw new AuthEnvironmentError(`${name} is required`);
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new AuthEnvironmentError(`${name} must be a valid PostgreSQL URL`);
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new AuthEnvironmentError(`${name} must use the postgres or postgresql protocol`);
  }
  if (!parsed.hostname || !parsed.username || !parsed.password || !parsed.pathname || parsed.pathname === "/") {
    throw new AuthEnvironmentError(`${name} must include host, database, username and password`);
  }
  if (parsed.searchParams.get("sslmode") !== "require") {
    throw new AuthEnvironmentError(`${name} must require TLS with sslmode=require`);
  }
  if (!parsed.hostname.endsWith(".neon.tech")) {
    throw new AuthEnvironmentError(`${name} must point to a Neon endpoint`);
  }
  return parsed;
}

/**
 * Runtime-only configuration. The direct migration credential is deliberately
 * not required or returned to the application runtime.
 */
export function parseAuthEnvironment(
  env: RuntimeEnvironment,
  nodeEnv: string | undefined = env.NODE_ENV
): AuthEnvironment {
  const pooled = parsePostgresUrl(env.DATABASE_URL, "DATABASE_URL");
  if (!pooled.hostname.includes("-pooler.")) {
    throw new AuthEnvironmentError("DATABASE_URL must use Neon's pooled endpoint for application traffic");
  }

  const secret = env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new AuthEnvironmentError("BETTER_AUTH_SECRET must contain at least 32 characters");
  }

  const authUrlValue = env.BETTER_AUTH_URL;
  if (!authUrlValue) throw new AuthEnvironmentError("BETTER_AUTH_URL is required");
  let authUrl: URL;
  try {
    authUrl = new URL(authUrlValue);
  } catch {
    throw new AuthEnvironmentError("BETTER_AUTH_URL must be a valid absolute URL");
  }

  const isLocalhost = ["localhost", "127.0.0.1", "[::1]"].includes(authUrl.hostname);
  if (authUrl.protocol !== "https:" && authUrl.protocol !== "http:") {
    throw new AuthEnvironmentError("BETTER_AUTH_URL must use HTTP or HTTPS");
  }
  if (authUrl.username || authUrl.password || authUrl.search || authUrl.hash) {
    throw new AuthEnvironmentError("BETTER_AUTH_URL must not contain credentials, query parameters or a fragment");
  }
  if (nodeEnv === "production" && authUrl.protocol !== "https:") {
    throw new AuthEnvironmentError("BETTER_AUTH_URL must use HTTPS in production");
  }
  if (authUrl.protocol !== "https:" && !isLocalhost) {
    throw new AuthEnvironmentError("BETTER_AUTH_URL must use HTTPS outside localhost");
  }

  return Object.freeze({
    databaseUrl: pooled.toString(),
    betterAuthSecret: secret,
    betterAuthUrl: authUrl.toString().replace(/\/$/, "")
  });
}

/** Direct connection reserved for schema/migration tooling, never app requests. */
export function parseMigrationEnvironment(env: RuntimeEnvironment): MigrationEnvironment {
  const direct = parsePostgresUrl(env.DIRECT_URL, "DIRECT_URL");
  if (direct.hostname.includes("-pooler.")) {
    throw new AuthEnvironmentError("DIRECT_URL must use Neon's direct endpoint for schema operations");
  }
  return Object.freeze({ directUrl: direct.toString() });
}
