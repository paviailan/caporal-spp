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
