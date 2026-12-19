# Architecture decision: capacity target of 500 candidates

- Status: proposed for review
- Date: 2026-12-11
- Scope: Caporal SPP web application
- Decision: design and validate the application for 500 registered candidate accounts, while scaling hosting and database plans only when measured usage or platform limits require it.

## Context

The product is expected to reach approximately 500 registered candidates. Registered accounts are not equivalent to concurrent active users. Capacity planning must therefore measure daily active users, peak concurrent requests, request mix, database query volume, CPU time, latency, errors, and storage rather than infer infrastructure needs from account count alone.

The current application uses Next.js 15, React 19, Better Auth, pg 8.23.1, and Neon PostgreSQL. The application currently creates a process-level pg.Pool with a maximum of five connections. No Cloudflare deployment, Hyperdrive binding, live Neon connection, or production environment is configured by this decision.

## Decision principles

1. Keep Neon PostgreSQL as the system of record and Better Auth as the authentication provider.
2. Keep the application and domain services independent from the hosting provider. Hosting-specific bindings belong in a narrow infrastructure adapter.
3. Do not replace or migrate the database merely to change hosting provider.
4. Do not connect a preview deployment to production data. Preview must use isolated credentials and a separate disposable/staging database when integration testing is required.
5. Never expose database URLs, Better Auth secrets, or migration credentials to client bundles or logs.
6. Keep schema migrations separate from runtime database credentials. DIRECT_URL remains migration-only.
7. Use pagination, bounded queries, indexes, rate limits, and server-side authorization for candidate and editorial APIs.
8. Preserve server-side role resolution. Client-supplied roles are never authoritative.
9. Keep the current hosting arrangement unchanged until a separate compatibility proof and deployment approval are complete.

## Cloudflare evaluation

Cloudflare Workers is the preferred hosting candidate to evaluate because it is independent of the existing Vercel projects. The current codebase should first be tested with the supported Next.js deployment path before any production decision.

Cloudflare's current documentation states:
- Workers Free: 100,000 requests per day and 10 ms CPU time per HTTP request.
- Workers Paid: 10 million requests/month and 30 million CPU-ms/month included, then $0.30 per additional million requests and $0.02 per additional million CPU-ms. The per-request CPU limit defaults to 30 seconds and can be configured up to five minutes. The plan starts at $5/month; confirm current pricing before activation.
- Hyperdrive supports node-postgres (pg) from version 8.16.3, with Node.js compatibility enabled.
- Hyperdrive has its own query and connection considerations and does not increase Neon compute/storage capacity.

These limits are platform ceilings, not a capacity guarantee. A 500-account product may fit the free request quota while still exceeding the free CPU allowance on some dynamic Next.js/authentication routes. The free tier must not be assumed sufficient until measured.

## Capacity model and validation gates

Treat 500 as registered accounts, not 500 simultaneous users. Before public launch, validate at least:
- 500 synthetic candidate accounts in an isolated test environment.
- A realistic mix of sign-in/session checks, course reads, QCM starts, answer submissions, progress reads, and session history.
- A baseline test at 10 concurrent active users and a stress test at 25 concurrent active users; extend the target if product analytics later show higher peaks.
- No cross-account data access, no role escalation, and no loss/duplication of QCM answers under retries.
- API latency and error-rate thresholds documented by the team before load testing; report p50/p95/p99 rather than averages alone.
- Database connection count, query latency, slow queries, CPU time per Worker invocation, request volume, and platform throttling.

The numerical concurrency levels above are initial engineering test targets, not a prediction of actual usage. Revise them using observed usage.

## Upgrade policy

Remain on free hosting while all of the following hold:
- No platform quota or CPU-limit errors in representative tests and normal operation.
- API latency and error-rate objectives are met.
- Neon compute, storage, connection, and data-transfer limits have sufficient headroom.
- Backups and restore procedures have been verified.

Move Cloudflare Workers to a paid plan when CPU limits, sustained request volume, observability needs, or production reliability requirements justify it. Scale Neon independently when database compute, storage, connection, or query performance requires it. Do not upgrade both providers automatically.

Configure spending alerts/limits where available. Review usage weekly during the first public cohort and monthly once stable. Any recurring spend must be approved before activation.

## Required implementation safeguards

- Keep the existing pg pool behind a server-only database factory so a hosting adapter can supply a Hyperdrive-backed connection without changing domain repositories.
- Confirm that pool lifecycle and connection reuse follow the selected runtime's guidance; do not assume a process-global pool behaves identically in a Worker isolate.
- Set explicit request timeouts, bounded pagination, and appropriate database statement/query timeouts.
- Add rate limiting for authentication, QCM submission, and sensitive endpoints.
- Add structured telemetry without recording passwords, tokens, session cookies, question answers where unnecessary, or personal data.
- Add health/readiness checks that do not disclose secrets or internal infrastructure details.
- Keep migrations on a separate controlled path using the direct Neon endpoint; never run migrations automatically at Worker startup.

## Non-goals

This decision does not:
- create a Cloudflare account or deploy anything;
- add Cloudflare dependencies or configuration;
- create or modify a Neon database;
- run migrations against a remote database;
- change authentication or database providers;
- change Vercel projects, branches, or deployments;
- authorize production release.

## Acceptance criteria for a future hosting proof of concept

1. A separate branch contains the hosting adapter/configuration only after a compatibility review.
2. Local CI still passes: dependency audit, TypeScript, unit tests, PostgreSQL integration tests, and production build.
3. Cloudflare build and preview deployment succeed without production credentials.
4. Better Auth signup, login, session retrieval, logout, and protected candidate/admin routes pass end-to-end tests.
5. Neon connectivity uses Hyperdrive or another explicitly validated supported connection path.
6. A repeatable load test covers 500 registered accounts and the agreed concurrent-usage profile.
7. Observed CPU/request/query/connection metrics and estimated monthly cost are documented.
8. No production deployment or paid-plan activation occurs without explicit approval.
