# Candidate sign-in and live QCM workspace — stage 9D

## Authentication UI

- `/connexion` provides email/password sign-in and candidate account creation using the Better Auth React client.
- The client uses the same-origin `/api/auth` endpoint; server secrets and database credentials are never bundled into browser code.
- New accounts are assigned the candidate role by the PostgreSQL-side default-role trigger from migration 0001. The form never accepts a role or privilege field.
- `/candidat/qcm` checks the Better Auth session in the browser for presentation. This is not the security boundary: every API request independently authenticates the server session and derives the candidate ID server-side.

## Live QCM flow

- Candidate chooses one of the two external tracks.
- The page creates a practice session, requests the next eligible published question, and displays the prompt and four options.
- The answer is submitted with an opaque delivery ID, selected option ID and fresh idempotency key.
- The correction appears only after the server returns the graded answer.
- The candidate can send one report for the delivered question, with an optional suggested answer.

The existing `/demo/candidat` remains a read-only synthetic walkthrough and is not changed to use real accounts or real question data.

## Current limitations

- No password-reset or email-verification user journey yet.
- No candidate session history/progress dashboard backed by Neon yet.
- No production Neon credentials, remote migration, deployment or production account creation has been performed.
