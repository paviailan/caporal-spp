import { describe, expect, it } from "vitest";
import {
  AuthEnvironmentError,
  parseAuthEnvironment,
  parseMigrationEnvironment
} from "./environment";

const runtime = {
  DATABASE_URL: "postgresql://app:secret@ep-example-pooler.eu-west-1.aws.neon.tech/app?sslmode=require",
  BETTER_AUTH_SECRET: "a-secure-test-secret-with-at-least-32-chars",
  BETTER_AUTH_URL: "http://localhost:3000",
  NODE_ENV: "development"
};

const directUrl = "postgresql://app:secret@ep-example.eu-west-1.aws.neon.tech/app?sslmode=require";

describe("parseAuthEnvironment", () => {
  it("accepts a pooled Neon runtime URL without requiring the migration credential", () => {
    const result = parseAuthEnvironment(runtime);
    expect(result.databaseUrl).toContain("-pooler.");
    expect(result.betterAuthUrl).toBe("http://localhost:3000");
    expect(Object.isFrozen(result)).toBe(true);
    expect("directUrl" in result).toBe(false);
  });

  it("rejects a non-pooled application URL", () => {
    expect(() => parseAuthEnvironment({ ...runtime, DATABASE_URL: directUrl }))
      .toThrow("DATABASE_URL must use Neon's pooled endpoint");
  });

  it("requires TLS on the runtime database URL", () => {
    expect(() => parseAuthEnvironment({
      ...runtime,
      DATABASE_URL: "postgresql://app:secret@ep-example-pooler.eu-west-1.aws.neon.tech/app"
    })).toThrow("sslmode=require");
  });

  it("rejects non-Neon database hosts", () => {
    expect(() => parseAuthEnvironment({
      ...runtime,
      DATABASE_URL: "postgresql://app:secret@localhost/app?sslmode=require"
    })).toThrow("must point to a Neon endpoint");
  });

  it("requires a sufficiently long Better Auth secret", () => {
    expect(() => parseAuthEnvironment({ ...runtime, BETTER_AUTH_SECRET: "short" }))
      .toThrow("at least 32 characters");
  });

  it("requires an absolute Better Auth URL", () => {
    expect(() => parseAuthEnvironment({ ...runtime, BETTER_AUTH_URL: "/auth" }))
      .toThrow("valid absolute URL");
  });

  it("requires HTTPS in production", () => {
    expect(() => parseAuthEnvironment({ ...runtime, NODE_ENV: "production" }))
      .toThrow("HTTPS in production");
  });

  it("rejects insecure non-local URLs outside production too", () => {
    expect(() => parseAuthEnvironment({
      ...runtime,
      BETTER_AUTH_URL: "http://caporal.example.com"
    })).toThrow("HTTPS outside localhost");
  });

  it("rejects non-web protocols even on localhost", () => {
    expect(() => parseAuthEnvironment({
      ...runtime,
      BETTER_AUTH_URL: "ftp://localhost:3000"
    })).toThrow("must use HTTP or HTTPS");
  });

  it("rejects credentials, query strings and fragments in the canonical URL", () => {
    for (const BETTER_AUTH_URL of [
      "https://user:password@caporal.example.com",
      "https://caporal.example.com?redirect=evil",
      "https://caporal.example.com#fragment"
    ]) {
      expect(() => parseAuthEnvironment({ ...runtime, BETTER_AUTH_URL }))
        .toThrow("must not contain credentials, query parameters or a fragment");
    }
  });

  it("allows the IPv6 loopback address for local development", () => {
    const result = parseAuthEnvironment({ ...runtime, BETTER_AUTH_URL: "http://[::1]:3000" });
    expect(result.betterAuthUrl).toBe("http://[::1]:3000");
  });

  it("does not include secret values in validation errors", () => {
    const secret = "super-private-secret-that-must-not-leak";
    try {
      parseAuthEnvironment({ ...runtime, BETTER_AUTH_SECRET: secret, DATABASE_URL: "not-a-url" });
      throw new Error("expected validation failure");
    } catch (error) {
      expect(error).toBeInstanceOf(AuthEnvironmentError);
      expect((error as Error).message).not.toContain(secret);
      expect((error as Error).message).not.toContain("app:secret");
    }
  });
});

describe("parseMigrationEnvironment", () => {
  it("accepts a direct Neon endpoint without returning it to runtime configuration", () => {
    const result = parseMigrationEnvironment({ DIRECT_URL: directUrl });
    expect(result.directUrl).toContain(".neon.tech");
    expect(result.directUrl).not.toContain("-pooler.");
    expect(Object.isFrozen(result)).toBe(true);
  });

  it("rejects a pooled endpoint for schema operations", () => {
    expect(() => parseMigrationEnvironment({
      DIRECT_URL: runtime.DATABASE_URL
    })).toThrow("DIRECT_URL must use Neon's direct endpoint");
  });

  it("does not require or accept a runtime database URL", () => {
    expect(() => parseMigrationEnvironment({})).toThrow("DIRECT_URL is required");
  });
});
