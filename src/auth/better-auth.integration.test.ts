import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { getMigrations } from "better-auth/db/migration";
import { createBetterAuth } from "./create-auth";
import { createBetterAuthServerAuthProvider } from "./better-auth-provider";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl)("Better Auth PostgreSQL lifecycle", () => {
  const schemaName = "auth_test";
  const pool = new Pool({
    connectionString: databaseUrl,
    max: 3,
    connectionTimeoutMillis: 5_000
  });
  const auth = createBetterAuth(pool, {
    baseURL: "http://localhost:3000",
    secret: "integration-only-secret-with-more-than-32-characters",
    schemaName
  });

  let cookieHeader = "";
  let userId = "";

  function request(path: string, method: "GET" | "POST", body?: unknown, cookie = cookieHeader) {
    return auth.handler(new Request(`http://localhost:3000/api/auth/${path}`, {
      method,
      headers: {
        origin: "http://localhost:3000",
        ...(body ? { "content-type": "application/json" } : {}),
        ...(cookie ? { cookie } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    }));
  }

  function responseCookies(response: Response): string[] {
    const headers = response.headers as Headers & { getSetCookie?: () => string[] };
    return headers.getSetCookie?.() ?? [response.headers.get("set-cookie") ?? ""];
  }

  beforeAll(async () => {
    await pool.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    const migrations = await getMigrations(auth.options);
    await migrations.runMigrations();
  });

  afterAll(async () => {
    await pool.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    await pool.end();
  });

  it("creates a candidate with a UUID and issues a session cookie", async () => {
    const response = await request("sign-up/email", "POST", {
      name: "Integration Candidate",
      email: "candidate@example.test",
      password: "A-strong-test-password-2026!"
    });

    expect(response.status).toBe(200);
    const payload = await response.json() as { user?: { id?: string; email?: string } };
    expect(payload.user?.email).toBe("candidate@example.test");
    expect(payload.user?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    userId = payload.user!.id!;

    cookieHeader = responseCookies(response)
      .map(value => value.split(";")[0])
      .filter(Boolean)
      .join("; ");
    expect(cookieHeader).toContain("better-auth");
  }, 30_000);

  it("reads the authenticated user from the server-validated session", async () => {
    const provider = createBetterAuthServerAuthProvider(auth, async () => new Headers({
      cookie: cookieHeader
    }));
    const authenticatedId = await provider.getAuthenticatedUserId();
    expect(authenticatedId).toBe(userId);

    const response = await request("get-session", "GET");
    expect(response.status).toBe(200);
    const payload = await response.json() as { user?: { id?: string }; session?: unknown };
    expect(payload.user?.id).toBe(userId);
    expect(payload.session).toBeTruthy();
  }, 30_000);

  it("rejects a request without a session", async () => {
    const provider = createBetterAuthServerAuthProvider(auth, async () => new Headers());
    await expect(provider.getAuthenticatedUserId()).resolves.toBeNull();
  });

  it("revokes the session on sign-out and leaves no active session row", async () => {
    const response = await request("sign-out", "POST");
    expect(response.status).toBe(200);

    const sessionResponse = await request("get-session", "GET");
    expect(sessionResponse.status).toBe(200);
    await expect(sessionResponse.json()).resolves.toBeNull();

    const result = await pool.query(
      `SELECT count(*)::int AS count FROM "${schemaName}"."session" WHERE "userId" = $1`,
      [userId]
    );
    expect(result.rows[0].count).toBe(0);
  }, 30_000);
});

void integration;
