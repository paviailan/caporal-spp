import { describe, expect, it } from "vitest";
import { AuthEnvironmentError, parseAuthEnvironment } from "./environment";

const base = {
  DATABASE_URL: "postgresql://app:secret@ep-example-pooler.eu-west-1.aws.neon.tech/app?sslmode=require",
  DIRECT_URL: "postgresql://app:secret@ep-example.eu-west-1.aws.neon.tech/app?sslmode=require",
  BETTER_AUTH_SECRET: "a-secure-test-secret-with-at-least-32-chars",
  BETTER_AUTH_URL: "http://localhost:3000",
  NODE_ENV: "development"
};

describe("parseAuthEnvironment", () => {
  it("accepts a Neon pooled runtime URL and direct migration URL", () => {
    const result = parseAuthEnvironment(base);
    expect(result.databaseUrl).toContain("-pooler.");
    expect(result.directUrl).not.toContain("-pooler.");
    expect(result.betterAuthUrl).toBe("http://localhost:3000");
    expect(Object.isFrozen(result)).toBe(true);
  });

  it("rejects a non-pooled application URL", () => {
    expect(() => parseAuthEnvironment({ ...base, DATABASE_URL: base.DIRECT_URL }))
      .toThrow("DATABASE_URL must use Neon's pooled endpoint");
  });

  it("rejects a pooled direct migration URL", () => {
    expect(() => parseAuthEnvironment({ ...base, DIRECT_URL: base.DATABASE_URL }))
      .toThrow("DIRECT_URL must use Neon's direct endpoint");
  });

  it("requires TLS on both database URLs", () => {
    expect(() => parseAuthEnvironment({
      ...base,
      DATABASE_URL: "postgresql://app:secret@ep-example-pooler.eu-west-1.aws.neon.tech/app"
    })).toThrow("sslmode=require");
  });

  it("rejects non-Neon database hosts", () => {
    expect(() => parseAuthEnvironment({
      ...base,
      DATABASE_URL: "postgresql://app:secret@localhost/app?sslmode=require"
    })).toThrow("must point to a Neon endpoint");
  });

  it("requires a sufficiently long Better Auth secret", () => {
    expect(() => parseAuthEnvironment({ ...base, BETTER_AUTH_SECRET: "short" }))
      .toThrow("at least 32 characters");
  });

  it("requires an absolute Better Auth URL", () => {
    expect(() => parseAuthEnvironment({ ...base, BETTER_AUTH_URL: "/auth" }))
      .toThrow("valid absolute URL");
  });

  it("requires HTTPS in production", () => {
    expect(() => parseAuthEnvironment({ ...base, NODE_ENV: "production" }))
      .toThrow("HTTPS in production");
  });

  it("rejects insecure non-local URLs outside production too", () => {
    expect(() => parseAuthEnvironment({
      ...base,
      BETTER_AUTH_URL: "http://caporal.example.com"
    })).toThrow("HTTPS outside localhost");
  });

  it("rejects non-web protocols even on localhost", () => {
    expect(() => parseAuthEnvironment({
      ...base,
      BETTER_AUTH_URL: "ftp://localhost:3000"
    })).toThrow("must use HTTP or HTTPS");
  });

  it("rejects credentials, query strings and fragments in the canonical URL", () => {
    for (const BETTER_AUTH_URL of [
      "https://user:password@caporal.example.com",
      "https://caporal.example.com?redirect=evil",
      "https://caporal.example.com#fragment"
    ]) {
      expect(() => parseAuthEnvironment({ ...base, BETTER_AUTH_URL }))
        .toThrow("must not contain credentials, query parameters or a fragment");
    }
  });

  it("allows the IPv6 loopback address for local development", () => {
    const result = parseAuthEnvironment({ ...base, BETTER_AUTH_URL: "http://[::1]:3000" });
    expect(result.betterAuthUrl).toBe("http://[::1]:3000");
  });

  it("does not include secret values in validation errors", () => {
    const secret = "super-private-secret-that-must-not-leak";
    try {
      parseAuthEnvironment({ ...base, BETTER_AUTH_SECRET: secret, DATABASE_URL: "not-a-url" });
      throw new Error("expected validation failure");
    } catch (error) {
      expect(error).toBeInstanceOf(AuthEnvironmentError);
      expect((error as Error).message).not.toContain(secret);
      expect((error as Error).message).not.toContain("app:secret");
    }
  });
});
