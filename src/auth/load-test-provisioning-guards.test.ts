import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const provisionScript = resolve(process.cwd(), "scripts/provision-load-test.mjs");
const cleanupScript = resolve(process.cwd(), "scripts/cleanup-load-test.mjs");

const baseEnvironment: NodeJS.ProcessEnv = {
  ...process.env,
  STAGING_BASE_URL: "https://caporal-staging.workers.dev",
  STAGING_DATABASE_URL: "postgresql://load_user:load_password@ep-caporal-test.neon.tech/caporal-staging?sslmode=require",
  LOAD_TEST_PASSWORD: "synthetic-only-password-12345",
  LOAD_TEST_RUN_ID: "guard-test",
  CANDIDATE_COUNT: "1"
};

function runScript(script: string, environment: NodeJS.ProcessEnv) {
  return spawnSync(process.execPath, [script], {
    cwd: process.cwd(),
    env: environment,
    encoding: "utf8",
    timeout: 5_000
  });
}

describe("staging load-test tooling safety guards", () => {
  it("refuses provisioning unless the explicit staging opt-in is present", () => {
    const environment = { ...baseEnvironment };
    delete environment.ALLOW_STAGING_SEED;
    const result = runScript(provisionScript, environment);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("ALLOW_STAGING_SEED=YES");
  });

  it("rejects a production-looking Worker hostname before making HTTP requests", () => {
    const result = runScript(provisionScript, {
      ...baseEnvironment,
      ALLOW_STAGING_SEED: "YES",
      STAGING_BASE_URL: "https://caporal-spp.example.com"
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("hostname must visibly identify a staging, test or preview environment");
  });

  it("rejects pooled or non-allowlisted Neon databases before connecting", () => {
    const pooled = runScript(provisionScript, {
      ...baseEnvironment,
      ALLOW_STAGING_SEED: "YES",
      STAGING_DATABASE_URL: "postgresql://load_user:load_password@ep-caporal-test-pooler.neon.tech/caporal-staging?sslmode=require"
    });
    expect(pooled.status).toBe(1);
    expect(pooled.stderr).toContain("direct, non-pooled staging URL");

    const wrongDatabase = runScript(provisionScript, {
      ...baseEnvironment,
      ALLOW_STAGING_SEED: "YES",
      STAGING_DATABASE_URL: "postgresql://load_user:load_password@ep-caporal-test.neon.tech/neondb?sslmode=require"
    });
    expect(wrongDatabase.status).toBe(1);
    expect(wrongDatabase.stderr).toContain("Database name must be");
  });

  it("requires the exact run-specific confirmation before cleanup", () => {
    const environment: NodeJS.ProcessEnv = { ...baseEnvironment, ALLOW_STAGING_SEED: "YES" };
    delete environment.CONFIRM_LOAD_TEST_CLEANUP;
    const result = runScript(cleanupScript, environment);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("CONFIRM_LOAD_TEST_CLEANUP=DELETE-guard-test");
  });

  it("refuses cleanup against any database outside the explicit staging allowlist", () => {
    const result = runScript(cleanupScript, {
      ...baseEnvironment,
      ALLOW_STAGING_SEED: "YES",
      CONFIRM_LOAD_TEST_CLEANUP: "DELETE-guard-test",
      STAGING_DATABASE_URL: "postgresql://load_user:load_password@ep-caporal-test.neon.tech/production?sslmode=require"
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Database name must be");
  });
});
