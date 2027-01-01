# Candidate journey load test (k6)

Preparation only. This script has **not** been run against Cloudflare or Neon. Never point it at production.

## Preconditions

1. Deploy the exact candidate commit to a dedicated non-production Worker.
2. Use a dedicated non-production Neon branch/database and a Hyperdrive binding with query caching disabled.
3. Create one synthetic candidate account per virtual user. Give each account enough seeded QCM questions to cover the run.
4. Sign in each account over HTTPS and export its complete `Cookie` header into a private text file, one account per line. Use only disposable staging sessions.
5. Keep that cookie file outside the repository, restrict its filesystem permissions, and never paste cookies into shell history, CI logs, Git, or chat.
6. Install k6 locally and confirm the Worker smoke tests pass before increasing concurrency.

The script refuses to start if there are fewer unique cookie lines than `TARGET_VUS`. Each virtual user uses its own candidate cookie.

## Provisioning the synthetic staging dataset

The repository includes scripts/provision-load-test.mjs. It creates or reuses up to 500 Better Auth candidate accounts through the staging HTTP API, verifies each session and active classic preparation (onboarding), writes one private cookie per account, and inserts 100 clearly-labelled synthetic questions into the Neon staging database. It stops all workers on HTTP 429; respect the provider cooldown before a manual rerun. A stopped run never seeds questions or writes the normal k6 cookie file. Already completed sessions are saved in an explicitly partial, owner-only file; do not treat it as a complete capacity run.

The script has hard safety gates:
- ALLOW_STAGING_SEED=YES is mandatory.
- The database must be a Neon direct, non-pooled endpoint using TLS, and its database name must be caporal-staging, caporal-loadtest, or caporal-test.
- The Worker URL must be HTTPS and its hostname must visibly contain staging, test or preview; localhost and production-looking hosts are rejected.
- Candidate count is capped at 500 and signup concurrency at 5.
- Cookie output is written with owner-only permissions; .secrets/ and candidate cookie files are gitignored.
- Synthetic questions are explicitly marked as load-test fixtures, not learning content.

Run only after the staging Worker and its dedicated non-production Neon database are ready. Use a unique run ID for each independent dataset. A repeated run ID reuses the same candidate accounts and checks existing question fixtures instead of overwriting them.

```bash
npm ci
read -s -p 'Synthetic candidate password (16+ characters): ' LOAD_TEST_PASSWORD
echo
export LOAD_TEST_PASSWORD
export ALLOW_STAGING_SEED=YES
export STAGING_BASE_URL='https://<staging-worker-domain>'
export STAGING_DATABASE_URL='<direct Neon staging URL for caporal-staging, with sslmode=require>'
export LOAD_TEST_RUN_ID='dec-2026-smoke'
export CANDIDATE_COUNT=5
export AUTH_CONCURRENCY=1
export CANDIDATE_COOKIES_FILE="$PWD/.secrets/caporal-staging-cookies.txt"
node scripts/provision-load-test.mjs
unset LOAD_TEST_PASSWORD
```

For the 500-account preparation, change CANDIDATE_COUNT=500 and use a new LOAD_TEST_RUN_ID. Keep the password in a secret manager or a secure local environment; never put it in Git, chat, shell history, or CI output. The script provisions accounts before seeding questions, so a database-seeding failure can leave disposable accounts behind; rerunning the same run ID is safe and will reuse them. Delete the synthetic accounts and fixtures when the staging test campaign is complete.

The provisioner has not been run: no staging Worker, Neon staging URL, or credentials are configured in this repository.

## Cleanup after the test campaign

A separate cleanup script removes only accounts and QCM fixtures carrying the exact run ID. It uses the same dedicated database-name/TLS safeguards and requires an explicit confirmation string. Review the run ID carefully before executing it.

```bash
export ALLOW_STAGING_SEED=YES
export STAGING_DATABASE_URL='<direct Neon staging URL for caporal-staging, with sslmode=require>'
export LOAD_TEST_RUN_ID='dec-2026-smoke'
export CONFIRM_LOAD_TEST_CLEANUP='DELETE-dec-2026-smoke'
node scripts/cleanup-load-test.mjs
```

The cleanup is transactional and removes candidate reports/events, answers, deliveries, sessions, synthetic question editorial/source/version/option rows, questions, and the synthetic Better Auth user records. It does not drop the database or modify non-matching user accounts. Keep the cookie file private and delete it separately after the test.

## Short smoke run

Use five synthetic accounts and short stages to validate the journey without running the full capacity profile:

```bash
BASE_URL="https://<staging-worker-domain>" \
TARGET_VUS=5 \
CANDIDATE_COOKIES_FILE="/secure/path/candidate-cookies.txt" \
BASELINE_DURATION=5s \
SMALL_DURATION=5s \
MEDIUM_DURATION=5s \
LARGE_DURATION=5s \
STRESS_DURATION=5s \
TARGET_RAMP_DURATION=5s \
TARGET_HOLD_DURATION=15s \
k6 run tests/load/candidate-journey.k6.js
```

## Planned staged profile

With 500 synthetic accounts, the defaults ramp through 5, 25, 50, 100, 250 and 500 virtual users, then hold 500 users for 15 minutes. The test journey reads progress, starts a practice session, requests a question, submits an answer with a unique idempotency key, and reads progress again. It completes and replaces a session when no further question is available.

```bash
BASE_URL="https://<staging-worker-domain>" \
TARGET_VUS=500 \
CANDIDATE_COOKIES_FILE="/secure/path/candidate-cookies.txt" \
k6 run tests/load/candidate-journey.k6.js
```

## Limits and interpretation

- This is a candidate journey workload, not a pure HTTP throughput benchmark.
- It does not create accounts, seed questions, or configure Cloudflare/Neon.
- It does not test editorial load or database fault injection.
- It uses the first answer option intentionally; correctness is not scored by the load generator.
- The script's HTTP error and check thresholds are guardrails, not a substitute for agreed p95/p99 latency and cost SLOs.
- Stop the run immediately if staging limits, database utilization, errors, or latency become unsafe. Record the commit SHA, Worker version, Neon compute tier, Hyperdrive configuration, test window and raw k6 summary with each result.
