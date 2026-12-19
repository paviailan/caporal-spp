# Candidate data isolation and PostgreSQL index review

Status: static review of source-controlled SQL and repository queries. No staging database was available, so this is not an EXPLAIN/ANALYZE report and makes no live performance claim.

## 1. Candidate ownership boundaries reviewed

The candidate repository receives the authenticated candidate ID from its service layer. Candidate-facing reads and mutations consistently include that ID in their ownership predicates:

| Operation | Ownership condition |
|---|---|
| Start session | `candidate_id` is written from the authenticated identity |
| Issue/resume question | session ID **and** candidate ID |
| Submit answer | session ID **and** candidate ID; delivery token is also scoped to both |
| Submit report | session ID **and** candidate ID; delivery token is also scoped to both |
| List sessions | candidate ID |
| Complete/abandon session | session ID **and** candidate ID |
| Read progress | attempt candidate ID, joined to its session on both session and candidate IDs |

The schema adds a second line of defence: issued questions reference a practice session through the composite key `(session_id, candidate_id, track_id)`; attempts reference an issued question through a composite key that includes session, candidate, question and version. These constraints prevent internally inconsistent cross-candidate rows even if an application insert is malformed.

The PostgreSQL integration test now creates two ordinary candidate identities and exercises cross-candidate attempts to issue, answer, report against, list and close another candidate's session. It also checks that the second candidate's progress remains empty and that their own session remains isolated.

This is repository-level integration coverage against disposable PostgreSQL. It does not replace an authenticated HTTP test using two independent Better Auth cookies on a deployed Worker.

## 2. Existing indexes mapped to query paths

| Query path | Existing supporting index/constraint | Assessment |
|---|---|---|
| Candidate session history | `practice_sessions_candidate_started_idx(candidate_id, started_at DESC)` | Supports candidate filter and newest-first ordering. Optional track filter may remain a residual filter. |
| Pending question for a session | `issued_questions_one_pending_per_session_idx(session_id) WHERE consumed_at IS NULL` | Enforces at most one pending delivery and supports session lookup. |
| Candidate/session issued-question history | `issued_questions_candidate_session_idx(candidate_id, session_id, issued_at)` | Supports candidate/session scoping; consumed state may be filtered after lookup. |
| Delivery-token lookup | Unique constraint on `delivery_token` | Supports answer/report lookup by token; ownership columns are still checked in the query. |
| Answer idempotency | Unique `(candidate_id, idempotency_key)` | Enforces per-candidate idempotency and supports retry lookup. |
| Candidate answer history/progress | `practice_attempts_candidate_answered_idx(candidate_id, answered_at DESC)` | Supports candidate-scoped history; query also filters track after joining questions. |
| Session answer aggregation | `practice_attempts_session_idx(session_id, answered_at)` | Supports session-scoped aggregation. |
| Published question selection | `questions_track_status_idx(track_id, status)` | Supports track/status filter. Domain/chapter and question-version difficulty are additional filters; the ordered selection may still sort. |
| Question-version and option lookup | Primary key `question_versions(question_id, version)`; option unique key `(question_id, version, position)` | Supports exact version lookup and ordered options. |
| Editorial queue | `question_reports_status_created_idx(status, created_at DESC)` | Supports status filtering and newest-first queue. |
| Candidate report history | `question_reports_candidate_history_idx(reporter_id, created_at DESC)` | Supports candidate-scoped report history. |
| Report event history | `question_report_events_report_idx(report_id, created_at)` | Supports chronological event retrieval. |

## 3. Candidate index candidates — do not add blindly

Two paths merit measurement once representative staging data exists:

1. **Published question selection.** The current index begins with `(track_id, status)`, while the picker orders by `created_at, id` and optionally filters domain/chapter and version difficulty. Capture `EXPLAIN (ANALYZE, BUFFERS)` for the default picker and each common filtered picker. Consider a partial index for published questions only if the plan shows meaningful scanning/sorting cost. The right key order depends on actual filter selectivity and whether the deterministic ordering is important.
2. **Progress history.** The query filters attempts by candidate and track (track comes from the question join) and orders by `answered_at, id`. Capture plans at realistic candidate history sizes before considering a wider `(candidate_id, answered_at, id)` index or a denormalized track key. Avoid duplicating indexes without evidence.

Do not create both indexes pre-emptively: extra write amplification and storage matter for a write-heavy answer-submission path.

## 4. Staging EXPLAIN/ANALYZE checklist

Run only on a dedicated non-production Neon branch populated with synthetic data (including 500 candidates and realistic question/attempt history):

- Candidate session list at 0, 10, and 50 sessions.
- Candidate progress at 0, 100, 1,000, and 10,000 attempts.
- Question picker with default filters and domain/chapter/difficulty filters.
- Pending delivery resume and next-question issuance.
- Answer idempotency retry and first-time answer insert.
- Editorial report queue at open/in-review/resolved distributions.

For each query record: SQL fingerprint, row estimate vs actual rows, loops, shared buffer hits/reads, sort method/spill, execution time, and database compute tier. Use `EXPLAIN (ANALYZE, BUFFERS)` only on safe read queries or inside a rolled-back transaction when the statement writes. Do not execute writes against production for plan inspection.

## 5. Release checks still required

- Two-cookie HTTP isolation test against the actual staging Worker.
- Live Better Auth session verification and candidate ownership checks through the route handlers.
- Staging database query plans and latency under representative synthetic data.
- k6 smoke and concurrency runs using distinct synthetic accounts.

No Neon production connection, schema migration, index creation, Worker deployment or live load test was performed for this review.
