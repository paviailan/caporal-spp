import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import assert from "node:assert/strict";

const origin = "http://127.0.0.1:4188";
const databaseUrl = "postgresql://postgres:postgres@127.0.0.1:5432/caporal_capacity_ci";
const runtimeUrl = "postgresql://caporal_capacity_runtime:local-fixture-only@127.0.0.1:5432/caporal_capacity_ci";
const track = "external-classic";
const runId = "LOCAL-CI";
if (process.env.GITHUB_ACTIONS !== "true" || process.env.CAPORAL_LOCAL_CAPACITY !== "YES"
  || process.env.DATABASE_URL !== runtimeUrl || process.env.BETTER_AUTH_URL !== origin
  || process.env.DIRECT_URL || process.env.BASE_URL) {
  throw new Error("Refusing to run outside the exact disposable CI environment");
}
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let stopped = false;
let calls = 0;
const measurements = [];
async function request(path, {body, method, cookie, label, expected = 200} = {}) {
  if (stopped) throw new Error("Run stopped; no further requests");
  if (++calls > 80 || !path.startsWith("/api/") || path.startsWith("//")) throw new Error("Request bound exceeded");
  const url = new URL(path, origin);
  assert.equal(url.origin, origin);
  const started = performance.now();
  try {
    const response = await fetch(url, {
      method: method ?? (body !== undefined ? "POST" : "GET"),
      headers: {Origin: origin, "Content-Type":"application/json", ...(cookie ? {Cookie:cookie} : {})},
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect:"manual", signal:AbortSignal.timeout(15000)
    });
    measurements.push({label, status:response.status, ms:performance.now()-started});
    if (response.status === 429) { stopped = true; throw new Error("HTTP 429 at " + label + "; stopped globally without retry"); }
    if (response.status !== expected) { stopped = true; throw new Error(label + ": HTTP " + response.status + " expected " + expected); }
    return response;
  } catch (error) {
    stopped = true;
    throw error;
  }
}
function cookieHeader(response) {
  const values = response.headers.getSetCookie().map(value => value.split(";")[0]);
  assert.ok(values.some(value => value.includes("session_token=")), "Missing session cookie");
  return values.join("; ");
}
async function account(i) {
  const email = "capacity-local-" + i + "@example.invalid";
  const name = "Synthetic candidate " + i;
  const password = "Local-fixture-only-" + randomUUID();
  await (await request("/api/auth/sign-up/email",{body:{name,email,password},label:"signup"})).arrayBuffer();
  const signin = await request("/api/auth/sign-in/email",{body:{email,password},label:"signin"});
  const cookie = cookieHeader(signin);
  await signin.arrayBuffer();
  const session = await (await request("/api/auth/get-session",{cookie,label:"session"})).json();
  assert.equal(session.user.email,email);
  assert.ok(session.user.id);
  const onboarding = await (await request("/api/candidate/onboarding",{cookie,label:"onboarding-read"})).json();
  assert.equal(onboarding.data.activePreparation,null);
  await (await request("/api/candidate/onboarding",{cookie,label:"onboarding-create",expected:201,body:{displayName:name,track,weeklyAvailability:[{weekday:1,minutes:60},{weekday:3,minutes:60},{weekday:5,minutes:60}],weeklyTargetMinutes:180,physicalPreparationEnabled:false}})).arrayBuffer();
  const active = await (await request("/api/candidate/onboarding",{cookie,label:"onboarding-verify"})).json();
  assert.equal(active.data.activePreparation.track,track);
  return {cookie,id:session.user.id};
}
async function journey(account) {
  const cookie = account.cookie;
  const progressPath = "/api/candidate/progress?track=" + encodeURIComponent(track);
  assert.ok((await (await request(progressPath,{cookie,label:"progress-before"})).json()).data);
  const started = await (await request("/api/practice-sessions",{cookie,label:"start",expected:201,body:{track}})).json();
  const id = started.data.id;
  assert.ok(id);
  const prefix = "/api/practice-sessions/" + encodeURIComponent(id);
  const {data: issued} = await (await request(prefix + "/questions/next",{cookie,label:"next",body:{domainId:"math-arithmetic",chapterId:"MATH-01"}})).json();
  assert.ok(issued.question && issued.deliveryId);
  assert.equal(issued.question.options.length,4);
  const payload = {deliveryId:issued.deliveryId,selectedOptionId:issued.question.options[0].id,idempotencyKey:randomUUID()};
  assert.ok((await (await request(prefix+"/answers",{cookie,label:"answer",body:payload})).json()).data);
  assert.ok((await (await request(progressPath,{cookie,label:"progress-after"})).json()).data);
  const closed = await (await request(prefix+"/complete",{cookie,label:"complete",method:"POST"})).json();
  assert.equal(closed.data.status,"completed");
}
async function seedSyntheticQuestionBank() {
  const pool = new Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 10_000 });
  const client = await pool.connect();
  const questionCount = 12;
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

async function verifyDatabase() {
  const pool = new Pool({connectionString:databaseUrl});
  try {
    const counts = (await pool.query("select (select count(*)::int from auth.\"user\") as users, (select count(*)::int from app_private.practice_attempts) as attempts, (select count(distinct candidate_id)::int from app_private.practice_attempts) as candidates, (select count(*)::int from app_private.practice_sessions where status='completed') as completed")).rows[0];
    assert.deepEqual(counts,{users:3,attempts:6,candidates:3,completed:6});
    console.log("Verified disposable DB counters:", JSON.stringify(counts));
  } finally { await pool.end(); }
}
function percentile(values, percentile) {
  const sorted = values.slice().sort((a,b)=>a-b);
  return Math.round(sorted[Math.ceil(sorted.length * percentile)-1]);
}
async function main() {
  assert.equal(await seedSyntheticQuestionBank(),12);
  const profiles = [];
  for (let i=1;i<=3;i++) {
    profiles.push(await account(i));
    await sleep(1200);
  }
  assert.equal(new Set(profiles.map(p=>p.id)).size,3);
  assert.equal(new Set(profiles.map(p=>p.cookie)).size,3);
  for (const n of [1,2,3]) {
    const start = performance.now();
    const results = await Promise.allSettled(profiles.slice(0,n).map(async p => {
      try { await journey(p); } catch (error) { stopped=true; throw error; }
    }));
    const failed = results.find(r=>r.status==="rejected");
    if (failed) throw failed.reason;
    console.log("Completed stage: " + n + " concurrent candidates, " + Math.round(performance.now()-start) + " ms");
    await sleep(1000);
  }
  await verifyDatabase();
}
try { await main(); }
catch (error) { console.error(error instanceof Error ? error.message : "Local exercise failed"); process.exitCode=1; }
finally {
  for (const label of new Set(measurements.map(m=>m.label))) {
    const rows = measurements.filter(m=>m.label===label);
    const values=rows.map(m=>m.ms);
    console.log(JSON.stringify({endpoint:label,count:rows.length,statuses:rows.map(m=>m.status),p50ms:percentile(values,.50),p95ms:percentile(values,.95)}));
  }
  console.log("HTTP calls:", calls, "stopped:", stopped);
}
