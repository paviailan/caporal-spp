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

it("stops on HTTP 429, preserves completed sessions privately and never seeds a partial run", async () => {
  const {mkdtemp,writeFile,readFile,readdir,stat,rm}=await import("node:fs/promises");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const folder=await mkdtemp(join(tmpdir(),"spp-load-guard-"));
  try {
    const hook=join(folder,"fetch-fixture.mjs"), calls=join(folder,"calls.txt"), output=join(folder,"cookies.txt");
    await writeFile(hook,`import {appendFileSync} from 'node:fs';
let signup=0,email='';globalThis.fetch=async (url,options={})=>{
 const p=new URL(url).pathname,m=options.method||'GET';appendFileSync(process.env.TEST_CALLS,m+' '+p+'\\n');
 const response=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json',...headers}});
 if(p.endsWith('/sign-up/email')){signup++;email=JSON.parse(options.body).email;return signup===1?response({}):response({private:'never log this body'},429,{'retry-after':'90'});}
 if(p.endsWith('/sign-in/email'))return response({},200,{'set-cookie':'synthetic_fixture=session; Path=/; HttpOnly'});
 if(p.endsWith('/get-session'))return response({user:{id:'10000000-0000-4000-8000-000000000001',email}});
 if(p.endsWith('/onboarding'))return m==='GET'?response({data:{activePreparation:null}}):response({data:{}},201);
 throw Error('unexpected network request');};`);
    const result=spawnSync(process.execPath,["--import",hook,provisionScript],{cwd:process.cwd(),env:{...baseEnvironment,ALLOW_STAGING_SEED:"YES",CANDIDATE_COUNT:"3",AUTH_CONCURRENCY:"1",CANDIDATE_COOKIES_FILE:output,TEST_CALLS:calls},encoding:"utf8",timeout:5000});
    expect(result.status).toBe(1);expect(result.stderr).toContain("HTTP 429");expect(result.stderr).toContain("90 seconds");expect(result.stderr).not.toContain("never log this body");
    const requests=(await readFile(calls,"utf8")).trim().split("\n");
    expect(requests).toEqual(["POST /api/auth/sign-up/email","POST /api/auth/sign-in/email","GET /api/auth/get-session","GET /api/candidate/onboarding","POST /api/candidate/onboarding","POST /api/auth/sign-up/email"]);
    const files=await readdir(folder);expect(files).not.toContain("cookies.txt");
    const partials=files.filter(f=>f.startsWith("cookies.txt.partial-guard-test-"));expect(partials).toHaveLength(1);
    const partial=join(folder,partials[0]);expect((await stat(partial)).mode&0o777).toBe(0o600);expect(await readFile(partial,"utf8")).toBe("synthetic_fixture=session\n");
  }finally{await rm(folder,{recursive:true,force:true})}
});
