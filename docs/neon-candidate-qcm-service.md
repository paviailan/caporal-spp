# Neon candidate QCM service — stage 9B

This stage replaces the candidate practice RPC dependency with a standard PostgreSQL repository and a Better Auth-backed application service. It does not remove or alter the legacy Supabase implementation.

## Runtime composition

- `src/auth/neon-candidate-practice-repository.ts`: transaction-scoped PostgreSQL persistence.
- `src/planning/neon-candidate-qcm-service.ts`: validates request contracts and derives the candidate ID from the trusted server session.
- `src/auth/neon-candidate-service.ts`: server-only composition using the Better Auth provider and shared Neon pool.

## Candidate operations

- Start a practice session for `external-classic` or `external-spv`.
- Issue the next eligible published question, optionally filtered by domain, chapter and difficulty.
- Submit an answer and receive its correction after grading.
- Submit one report for a question delivery.

## Transaction and security guarantees

- Every operation is scoped to the candidate ID read from Better Auth, never from request data.
- Session and delivery rows are locked during state changes.
- Question delivery returns only prompt, four options and pedagogical metadata; it never selects or serializes the correct option or explanation.
- Answer grading reads the answer key inside the answer-submission transaction, verifies the selected option belongs to the exact issued version, persists the result, and consumes the delivery.
- A transaction-scoped advisory lock serializes retries for a candidate/idempotency-key pair. An identical retry returns the original attempt; reuse with a different payload conflicts.
- A delivery can be answered only once, even with a different idempotency key.
- Reports are linked to the exact delivered question version and a server-read prompt snapshot; duplicate reports for the same delivery are rejected.
- Cross-candidate session and delivery access returns not-found rather than exposing another candidate's data.

## Validation

- Unit tests cover unauthenticated access, trusted identity, strict request fields, safe question projection, answer submission and report submission.
- PostgreSQL integration tests cover session creation, delivery secrecy, answer grading, idempotent retry, conflicting retry, consumed delivery, ownership isolation and duplicate reporting.

## Candidate progress and report history

- `GET /api/candidate/progress?track=...` returns chapter and learning-objective assessments for the authenticated candidate and requested active track.
- `GET /api/candidate/question-reports` returns the latest 100 reports owned by the authenticated candidate.
- The report history uses the immutable prompt snapshot stored at submission time and exposes the final decision, but never internal editorial comments or reviewer identities.
- The QCM workspace displays objective-level learning indicators and the candidate's report history.
- The report endpoint does not accept a candidate ID from the browser; the repository scopes the query to the Better Auth user ID.

## Still not included

- Removal of old Supabase RPCs or Supabase-specific migrations.
- Applying migrations to a real Neon project or production deployment.
