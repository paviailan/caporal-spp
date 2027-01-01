#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, chmod } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { Pool } from "pg";

const required = name => {
  const value = process.env[name];
  if (!value) throw new Error(name + " is required");
  return value;
};

const baseUrl = required("STAGING_BASE_URL").replace(/\/$/, "");
const databaseUrl = required("STAGING_DATABASE_URL");
const password = required("LOAD_TEST_PASSWORD");
const runId = required("LOAD_TEST_RUN_ID").toLowerCase();
const count = Number(process.env.CANDIDATE_COUNT || "500");
const concurrency = Number(process.env.AUTH_CONCURRENCY || "1");
const outputFile = resolve(process.env.CANDIDATE_COOKIES_FILE || "./.secrets/caporal-staging-cookies.txt");

if (process.env.ALLOW_STAGING_SEED !== "YES") {
  throw new Error("Refusing to seed: set ALLOW_STAGING_SEED=YES after verifying this is a disposable non-production environment");
}
if (!/^[a-z0-9][a-z0-9-]{2,30}$/.test(runId)) throw new Error("LOAD_TEST_RUN_ID must be 3-31 lowercase letters, digits or hyphens");
if (!Number.isInteger(count) || count < 1 || count > 500) throw new Error("CANDIDATE_COUNT must be an integer from 1 to 500");
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 5) throw new Error("AUTH_CONCURRENCY must be an integer from 1 to 5");
if (password.length < 16) throw new Error("LOAD_TEST_PASSWORD must contain at least 16 characters");

const workerUrl = new URL(baseUrl);
if (workerUrl.protocol !== "https:" || workerUrl.pathname !== "/" || workerUrl.username || workerUrl.password || workerUrl.search || workerUrl.hash) {
  throw new Error("STAGING_BASE_URL must be an HTTPS origin without credentials, query parameters or fragments");
}
if (!/(staging|test|preview)/i.test(workerUrl.hostname)) {
  throw new Error("STAGING_BASE_URL hostname must visibly identify a staging, test or preview environment");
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
if (baseUrl.includes("localhost") || baseUrl.includes("127.0.0.1")) {
  throw new Error("Use the deployed non-production staging Worker URL for authenticated load-test cookies");
}

function cookieHeader(response) {
  if (typeof response.headers.getSetCookie !== "function") {
    throw new Error("Node.js 20+ Headers.getSetCookie() support is required");
  }
  const cookies = response.headers.getSetCookie().map(value => value.split(";", 1)[0].trim()).filter(Boolean);
  if (!cookies.length) throw new Error("Better Auth returned no session cookies");
  return cookies.join("; ");
}

// A throttled staging origin is a stop signal, not a reason to bypass its limits.
// Share the stop state across workers and never retry automatically.
let stopReason = null;
function assertRunning() { if (stopReason) throw stopReason; }
function rejectRateLimit(response, operation) {
  if (response.status !== 429) return;
  const raw = response.headers.get("retry-after");
  const seconds = raw && /^\d{1,8}$/.test(raw) ? Number(raw) : null;
  throw new Error(operation + " was rate limited (HTTP 429); stopped all provisioning. " +
    (seconds === null ? "Respect the provider's cooldown before a manual rerun." : "Retry no earlier than " + seconds + " seconds, manually."));
}
async function stagingRequest(path, { body, cookie } = {}) {
  assertRunning();
  return fetch(baseUrl + path, {
    ...(body === undefined ? {} : { method: "POST", body: JSON.stringify(body) }),
    headers: { "content-type": "application/json", origin: baseUrl, referer: baseUrl + "/", ...(cookie ? { cookie } : {}) },
    redirect: "manual", signal: AbortSignal.timeout(30_000)
  });
}
async function provisionCandidate(index) {
  const email = "caporal-load-" + runId + "-" + String(index + 1).padStart(4, "0") + "@example.invalid";
  const name = "Load Candidate " + runId + " " + (index + 1);
  const signup = await stagingRequest("/api/auth/sign-up/email", { body: { name, email, password } });
  rejectRateLimit(signup, "Sign-up");
  // Reusing a prior synthetic account is allowed only after successful sign-in.
  if (!signup.ok && ![409, 422].includes(signup.status)) throw new Error("Sign-up failed for synthetic candidate " + (index + 1) + ": HTTP " + signup.status);
  await signup.arrayBuffer();
  const signin = await stagingRequest("/api/auth/sign-in/email", { body: { email, password } });
  rejectRateLimit(signin, "Sign-in");
  if (!signin.ok) throw new Error("Sign-in failed for synthetic candidate " + (index + 1) + ": HTTP " + signin.status);
  const cookie = cookieHeader(signin);
  await signin.arrayBuffer();
  const session = await stagingRequest("/api/auth/get-session", { cookie });
  rejectRateLimit(session, "Session verification");
  if (!session.ok) throw new Error("Session verification failed for synthetic candidate " + (index + 1) + ": HTTP " + session.status);
  const payload = await session.json();
  const userId = payload && payload.user && payload.user.id;
  if (typeof userId !== "string" || !/^[0-9a-f-]{36}$/i.test(userId) || payload.user.email !== email) {
    throw new Error("Better Auth session did not return the expected synthetic identity for candidate " + (index + 1));
  }
  // The actual practice endpoint requires active onboarding, not merely an auth cookie.
  const onboarding = await stagingRequest("/api/candidate/onboarding", { cookie });
  rejectRateLimit(onboarding, "Onboarding lookup");
  if (!onboarding.ok) throw new Error("Onboarding lookup failed: HTTP " + onboarding.status);
  const state = (await onboarding.json()).data;
  if (!state || !("activePreparation" in state)) throw new Error("Invalid onboarding response");
  if (state.activePreparation) {
    if (state.activePreparation.track !== "external-classic") throw new Error("Existing synthetic account has a different track; refusing to mutate it");
  } else {
    const created = await stagingRequest("/api/candidate/onboarding", { cookie, body: { displayName: name, track: "external-classic", weeklyAvailability: [{ weekday: 1, minutes: 60 }, { weekday: 3, minutes: 60 }, { weekday: 5, minutes: 60 }], weeklyTargetMinutes: 180, physicalPreparationEnabled: false } });
    rejectRateLimit(created, "Onboarding");
    if (created.status !== 201) throw new Error("Onboarding failed: HTTP " + created.status);
    await created.arrayBuffer();
  }
  return { index, cookie, userId };
}

async function provisionAccounts() {
  const accounts = new Array(count);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, count) }, async () => {
    while (!stopReason) {
      const index = cursor++;
      if (index >= count) return;
      try {
        const candidate = await provisionCandidate(index);
        accounts[candidate.index] = candidate;
        if ((candidate.index + 1) % 25 === 0 || candidate.index + 1 === count) {
          process.stdout.write("Authenticated and onboarded " + (candidate.index + 1) + "/" + count + " synthetic candidates\n");
        }
      } catch (error) {
        stopReason ??= error instanceof Error ? error : new Error("Synthetic provisioning failed");
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  });
  // Await every worker; a failure cannot leave unbounded background HTTP calls.
  await Promise.all(workers);
  const completed = accounts.filter(Boolean);
  if (stopReason) {
    // Never write a partial run to the normal k6 cookie file or seed questions.
    // Preserve completed synthetic sessions in an explicitly partial, private artifact.
    if (completed.length) {
      const partialPath = outputFile + ".partial-" + runId + "-" + Date.now();
      await mkdir(dirname(partialPath), { recursive: true, mode: 0o700 });
      await writeFile(partialPath, completed.map(a => a.cookie).join("\n") + "\n", { encoding: "utf8", mode: 0o600, flag: "wx" });
      await chmod(partialPath, 0o600);
      console.error("Saved " + completed.length + " completed synthetic sessions in a private partial file; no full capacity run was prepared.");
    }
    throw stopReason;
  }
  if (completed.length !== count || new Set(completed.map(a => a.cookie)).size !== count || new Set(completed.map(a => a.userId)).size !== count) throw new Error("Better Auth returned duplicate or incomplete synthetic sessions");
  await mkdir(dirname(outputFile), { recursive: true, mode: 0o700 });
  await writeFile(outputFile, completed.map(a => a.cookie).join("\n") + "\n", { encoding: "utf8", mode: 0o600 });
  await chmod(outputFile, 0o600);
  return outputFile;
}

async function seedSyntheticQuestionBank() {
  const pool = new Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 10_000 });
  const client = await pool.connect();
  const questionCount = 100;
  try {
    await client.query("begin");
    await client.query(
      "insert into app_private.pedagogical_domains (track_id,id,label,requires_expert_validation) values ('external-classic','math-arithmetic','Arithmétique',false) on conflict (track_id,id) do nothing"
    );
    await client.query(
      "insert into app_private.pedagogical_chapters (track_id,domain_id,id,label) values ('external-classic','math-arithmetic','MATH-01','Nombres entiers et décimaux') on conflict (track_id,domain_id,id) do nothing"
    );
    await client.query(
      "insert into app_private.learning_objectives (track_id,domain_id,chapter_id,id,label) values ('external-classic','math-arithmetic','MATH-01','MATH-01-OBJ-01','Lire, écrire, comparer et ordonner des nombres entiers et décimaux') on conflict (track_id,domain_id,chapter_id,id) do nothing"
    );

    for (let index = 1; index <= questionCount; index++) {
      const stableKey = "LOADTEST-" + runId + "-" + String(index).padStart(3, "0");
      let result = await client.query(
        "insert into app_private.questions (stable_key,track_id,domain_id,chapter_id,learning_objective_id,status,current_version) values ($1,'external-classic','math-arithmetic','MATH-01','MATH-01-OBJ-01','published',1) on conflict (stable_key) do nothing returning id",
        [stableKey]
      );
      let questionId = result.rows[0] && result.rows[0].id;
      if (!questionId) {
        result = await client.query("select id,status,current_version from app_private.questions where stable_key = $1", [stableKey]);
        questionId = result.rows[0] && result.rows[0].id;
      }
      if (!questionId) throw new Error("Unable to resolve seeded question " + stableKey);
      const questionState = await client.query("select status,current_version from app_private.questions where id = $1", [questionId]);
      if (questionState.rows[0]?.status !== "published" || questionState.rows[0]?.current_version !== 1) {
        throw new Error("Existing load-test question " + stableKey + " is not published at version 1; refusing to alter it");
      }

      const existing = await client.query(
        "select 1 from app_private.question_versions where question_id = $1 and version = 1",
        [questionId]
      );
      if (existing.rowCount) {
        const optionCount = await client.query(
          "select count(*)::int as count from app_private.question_options where question_id = $1 and version = 1",
          [questionId]
        );
        if (optionCount.rows[0].count !== 4) throw new Error("Existing load-test question " + stableKey + " is incomplete");
        continue;
      }

      const optionIds = Array.from({ length: 4 }, () => randomUUID());
      await client.query(
        "insert into app_private.question_versions (question_id,version,prompt,explanation,difficulty,estimated_seconds,correct_option_id) values ($1,1,$2,$3,1,15,$4)",
        [
          questionId,
          "QUESTION SYNTHÉTIQUE DE CHARGE " + index + ". Ceci n'est pas une question pédagogique. Quelle option de test est attendue ?",
          "Donnée synthétique réservée aux tests de charge. Ne pas utiliser pour préparer le concours.",
          optionIds[0]
        ]
      );
      for (let option = 0; option < 4; option++) {
        await client.query(
          "insert into app_private.question_options (id,question_id,version,option_text,position) values ($1,$2,1,$3,$4)",
          [optionIds[option], questionId, "Option synthétique " + String.fromCharCode(65 + option), option + 1]
        );
      }
      await client.query(
        "insert into app_private.question_sources (question_id,version,source_type,title,issuer,reference,verified_at,license_note) values ($1,1,'original_content','Fixture synthétique de test de charge','Caporal SPP — environnement de test',$2,current_date,'Donnée synthétique uniquement ; contenu non pédagogique.')",
        [questionId, stableKey]
      );
    }
    await client.query("commit");
    return questionCount;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

async function main() {
  console.log("Preparing " + count + " synthetic candidate accounts for run " + runId);
  console.log("Target database: " + databaseName + " (" + db.hostname + ")");
  const cookiePath = await provisionAccounts();
  const questionCount = await seedSyntheticQuestionBank();
  console.log("Created/verified " + count + " authenticated candidate sessions.");
  console.log("Created/verified " + questionCount + " clearly-labelled synthetic questions.");
  console.log("Private cookie file: " + cookiePath);
  console.log("Next: run the k6 smoke profile against this staging Worker only.");
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
