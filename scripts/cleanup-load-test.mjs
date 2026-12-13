#!/usr/bin/env node
import { Pool } from "pg";

const required = name => {
  const value = process.env[name];
  if (!value) throw new Error(name + " is required");
  return value;
};

const databaseUrl = required("STAGING_DATABASE_URL");
const runId = required("LOAD_TEST_RUN_ID").toLowerCase();
if (process.env.ALLOW_STAGING_SEED !== "YES") {
  throw new Error("Refusing cleanup: set ALLOW_STAGING_SEED=YES after verifying this is a disposable non-production database");
}
if (!/^[a-z0-9][a-z0-9-]{2,30}$/.test(runId)) throw new Error("LOAD_TEST_RUN_ID must be 3-31 lowercase letters, digits or hyphens");
if (process.env.CONFIRM_LOAD_TEST_CLEANUP !== "DELETE-" + runId) {
  throw new Error("Set CONFIRM_LOAD_TEST_CLEANUP=DELETE-" + runId + " to confirm deletion of this exact synthetic run");
}

const db = new URL(databaseUrl);
if (!["postgres:", "postgresql:"].includes(db.protocol) || !db.hostname.endsWith(".neon.tech")) {
  throw new Error("STAGING_DATABASE_URL must be a Neon PostgreSQL URL");
}
if (db.hostname.includes("-pooler.")) throw new Error("Use Neon's direct, non-pooled staging URL");
if (db.searchParams.get("sslmode") !== "require") throw new Error("STAGING_DATABASE_URL must require TLS with sslmode=require");
const databaseName = decodeURIComponent(db.pathname.replace(/^\//, ""));
if (!/^(caporal[-_]staging|caporal[-_]loadtest|caporal[-_]test)$/.test(databaseName)) {
  throw new Error("Database name must be caporal-staging, caporal-loadtest or caporal-test; refusing any other database");
}

async function main() {
  const pool = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 10_000 });
  const client = await pool.connect();
  try {
    await client.query("begin");
    const candidates = await client.query(
      'select id from auth."user" where email like $1',
      ["caporal-load-" + runId + "-%@example.invalid"]
    );
    const questions = await client.query(
      "select id from app_private.questions where stable_key like $1",
      ["LOADTEST-" + runId + "-%"]
    );
    const candidateIds = candidates.rows.map(row => row.id);
    const questionIds = questions.rows.map(row => row.id);
    console.log("Matched " + candidateIds.length + " synthetic accounts and " + questionIds.length + " load-test questions in " + databaseName + ".");

    if (questionIds.length) {
      await client.query(
        "delete from app_private.question_report_events where report_id in (select id from app_private.question_reports where question_id = any($1::uuid[]) or reporter_id = any($2::uuid[]))",
        [questionIds, candidateIds]
      );
    }
    await client.query(
      "delete from app_private.question_reports where reporter_id = any($1::uuid[]) or question_id = any($2::uuid[])",
      [candidateIds, questionIds]
    );
    await client.query(
      "delete from app_private.practice_attempts where candidate_id = any($1::uuid[]) or question_id = any($2::uuid[])",
      [candidateIds, questionIds]
    );
    await client.query(
      "delete from app_private.issued_questions where candidate_id = any($1::uuid[]) or question_id = any($2::uuid[])",
      [candidateIds, questionIds]
    );
    await client.query(
      "delete from app_private.practice_sessions where candidate_id = any($1::uuid[])",
      [candidateIds]
    );
    await client.query(
      "delete from app_private.question_editorial_events where question_id = any($1::uuid[])",
      [questionIds]
    );
    await client.query(
      "delete from app_private.editorial_reviews where question_id = any($1::uuid[])",
      [questionIds]
    );
    await client.query(
      "delete from app_private.question_sources where question_id = any($1::uuid[])",
      [questionIds]
    );
    await client.query(
      "delete from app_private.question_options where question_id = any($1::uuid[])",
      [questionIds]
    );
    await client.query(
      "delete from app_private.question_versions where question_id = any($1::uuid[])",
      [questionIds]
    );
    await client.query(
      "delete from app_private.questions where id = any($1::uuid[])",
      [questionIds]
    );
    await client.query(
      'delete from auth."user" where id = any($1::uuid[])',
      [candidateIds]
    );
    await client.query("commit");
    console.log("Cleanup committed. Synthetic candidate accounts, practice activity, reports and question fixtures for run " + runId + " were deleted.");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
