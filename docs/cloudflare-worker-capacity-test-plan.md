# Cloudflare Worker + Hyperdrive — runtime and capacity test plan

Status: preparation only. This plan does not create Cloudflare resources, run a load test, or authorize deployment.

## Goals

Validate the request-scoped Better Auth + PostgreSQL/Hyperdrive integration in a dedicated non-production environment, then measure whether the application can support a target population of 500 registered candidates.

Keep these capacity concepts separate:

- **500 registered candidates**: 500 accounts and their synthetic progress/session records exist.
- **Concurrent users**: candidates actively using the application at the same time.
- **Request rate**: HTTP requests reaching the Worker per second. It depends on user activity and think time, not just account count.

A test with 500 registered accounts is not a 500-concurrent-user test.

## Preconditions and safety

- Use a dedicated non-production Neon database, database role, Hyperdrive configuration, Worker environment, Better Auth secret and test origin.
- Hyperdrive query caching must be disabled for the application binding.
- Use synthetic candidate accounts and synthetic QCM content only. Never replay production cookies, candidate data, or credentials.
- Create a separate test account for each virtual user. Do not share one Better Auth session across concurrent virtual users.
- Ensure the test can be stopped immediately and has explicit limits on duration, request rate and database storage.
- Do not run destructive migrations during a load test.
- Record the exact commit SHA, Worker version, database branch/compute size, Hyperdrive settings, test script version and test window with every result.

## Phase A — functional Worker smoke tests

Run these in order before any load test:

| Area | Test | Expected result |
|---|---|---|
| Configuration | Missing Hyperdrive binding | Request fails closed; no Node/Neon fallback |
| Configuration | Missing/short Better Auth secret | Startup/request fails with a safe configuration error |
| Configuration | Invalid or non-HTTPS Better Auth URL | Configuration rejected |
| Authentication | Sign up and sign in with disposable account | Session created; cookie has expected secure attributes on HTTPS |
| Authentication | Read session using the request cookie | Correct user identity returned |
| Authentication | No cookie / invalid cookie | Unauthenticated response; no candidate data returned |
| Candidate | Read progress | Only the authenticated candidate's progress is returned |
| Candidate | Start practice session | Session belongs to authenticated candidate |
| Candidate | Submit answer and fetch next question | Progress and delivery state persist correctly |
| Candidate | Complete/abandon session | State transition is valid and idempotency behavior is understood |
| Editorial | Candidate accesses editorial route | 401/403; no editorial data exposed |
| Editorial | Authorized editor reads questions/reports | Allowed only for a seeded editorial role |
| Editorial | Revoke editor role, then retry | Access denied on the next request; no stale cached permission |
| Isolation | Two simultaneous accounts with different cookies | No cross-account session, binding or progress leakage |
| Recovery | Force a staging DB connection failure, restore it, retry | Safe error during outage; subsequent request can reconnect |

Capture status code, response time, correlation/request ID, Worker logs and relevant database/Hyperdrive metrics. Redact cookies, secrets and connection strings.

## Phase B — data and account preparation

Prepare synthetic data before testing:

- 500 candidate accounts with unique credentials and user IDs.
- A small, documented set of editorial roles (candidate, editor, expert validator, admin) using test identities only.
- Representative question catalogue and enough question deliveries to avoid all virtual users hitting the same records.
- Candidate progress records at different completion levels.
- A repeatable reset/cleanup script that targets only the dedicated staging database.

Verify that candidate ownership checks work before the load test begins.

## Phase C — staged concurrency ramp

Measure registered-account capacity and active concurrency independently.

Suggested ramp, subject to staging database limits:

| Stage | Virtual users | Hold period | Purpose |
|---|---:|---:|---|
| Baseline | 1–5 | 5 min | Confirm stable latency and logs |
| Small | 25 | 5 min | Find basic contention |
| Medium | 50 | 10 min | Observe connection reuse and query latency |
| Large | 100 | 10 min | Check Worker/DB behavior under sustained activity |
| Stress | 250 | 10 min | Identify the first saturation point |
| Target | 500 | 15 min | Validate the stated concurrency target, if the earlier stages remain healthy |

Use a gradual ramp between stages rather than an instantaneous jump. Stop and investigate if error rates rise sharply, database connections queue, latency grows continuously, or the database approaches its configured limits.

### Representative candidate journey

Each virtual user should use its own session and follow a realistic journey with think time:

1. Sign in or refresh the session.
2. Read candidate progress.
3. Start or resume a practice session.
4. Fetch the next question.
5. Submit an answer.
6. Read progress again.
7. Complete or abandon the session.

Mix read and write operations. Avoid an unrealistic test that sends only one endpoint repeatedly. Include a smaller, separately measured editorial workload; do not make all virtual users editors.

## Phase D — resilience and isolation

After the ramp test, run separate controlled tests:

- **Spike:** ramp from the baseline to the highest previously stable concurrency over a short, documented interval.
- **Soak:** maintain a stable load for 30–60 minutes only after the 15-minute target test is healthy.
- **Recovery:** stop traffic and verify latency, queue depth and database usage return to baseline.
- **Database interruption:** simulate a brief staging-only connection failure and verify the adapter's error/reconnect path.
- **Authorization:** attempt cross-account progress/session reads and candidate-to-editorial access.
- **Role revocation:** revoke a test editor role and verify the next authorization check observes it.

Do not combine fault injection with the first capacity run; isolate variables so failures are diagnosable.

## Metrics to collect

### Client / load generator
- Requests per second and completed virtual users.
- p50, p90, p95 and p99 latency by endpoint.
- HTTP status distribution, timeouts and connection failures.
- Journey completion rate.

### Cloudflare Worker
- Request count, errors, CPU time and duration.
- Invocation/subrequest limits and any runtime exceptions.
- Logs grouped by request ID, without sensitive headers.

### Hyperdrive and Neon
- Origin connection count and connection errors.
- Query latency and transaction duration.
- Database CPU/compute, active sessions, lock waits and slow queries.
- Pool/queue wait time where observable.
- Storage growth during the test.

### Application correctness
- Duplicate answer submissions and invalid state transitions.
- Candidate ownership violations (must be zero).
- Cross-account leakage (must be zero).
- Editorial authorization violations (must be zero).
- Failed writes or lost progress (must be zero).

## Release gates

Before the first run, agree and record numerical SLOs for p95/p99 latency, acceptable HTTP 5xx rate, request throughput, database utilization and cost ceiling. Do not infer these from a build passing.

Minimum safety gates:

- Zero cross-account data leakage.
- Zero unauthorized editorial access.
- Zero lost or corrupted candidate progress.
- No unexplained 5xx responses.
- No sustained growth in latency, lock waits or connection queueing during the hold period.
- A documented rollback and test-stop procedure.

A result is valid only for the tested commit, configuration and Neon compute tier. Changing the database tier, Hyperdrive settings, Worker code or workload invalidates the capacity conclusion and requires a rerun.

## Deliverables after staging access is available

1. Reproducible load script and exact command.
2. Smoke-test report with pass/fail evidence.
3. Load-test report with graphs and raw summary metrics.
4. Bottleneck analysis and prioritized fixes.
5. Capacity statement distinguishing 500 registered accounts from the highest tested concurrent-user count.

No live runtime or capacity claim should be made until these tests have actually run.
