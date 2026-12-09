# Neon candidate QCM persistence — stage 9A

This stage adds the standard PostgreSQL persistence model for candidate practice. It is separate from the legacy Supabase migrations and is never auto-applied.

## Migration order

1. Better Auth creates the `auth` schema and `auth."user"`.
2. `database/neon/migrations/0001_editorial_roles.sql`
3. `database/neon/migrations/0002_qcm_editorial.sql`
4. `database/neon/migrations/0003_candidate_practice.sql`

## Tables and invariants

- `practice_sessions`: candidate-owned session, one of the two supported external tracks, with explicit active/completed/abandoned lifecycle.
- `issued_questions`: immutable link between the candidate session and the exact question version delivered. Delivery tokens are opaque UUIDs; a question is issued at most once per session.
- `practice_attempts`: one answer per delivery, selected option constrained to that exact question version, unique idempotency key per candidate, server timestamp, optional learning-error category.
- `question_reports.issued_question_id`: optional link to the exact issued delivery. Nullable to preserve editorial/test records that did not originate in candidate practice; a candidate can report only once per delivery.

Candidate ownership is represented by composite foreign keys, not by trusting identifiers supplied by a browser. Application transactions must still lock the candidate-owned session and delivery rows before changing state.

## Answer-key confidentiality

The migration stores the correct option only in `question_versions.correct_option_id`. Candidate delivery SELECTs must explicitly project the prompt and four option IDs/texts and must never select or serialize `correct_option_id` or `explanation` before submission. Submission must grade inside one transaction, consume the delivery, and return the correction only after the answer has been accepted.

## Scope not yet delivered

This is a storage migration only. It does not create candidate HTTP routes, a candidate Neon repository, a candidate application service, or connect the UI. Legacy Supabase RPCs remain unchanged. No remote Neon migration has been run.
