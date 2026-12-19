# Resuming an active candidate practice session — stage 9F

## Behavior

- An active session can contain at most one unanswered delivery. A partial unique index on `issued_questions(session_id)` where `consumed_at is null` enforces this at the database layer.
- Calling the next-question operation while a delivery is pending returns the same delivery token, exact question version, prompt and options; it does not skip forward or create a second pending question.
- If a pending question was suspended or archived after it was issued, the repository marks that delivery consumed and can continue with another eligible published question.
- The candidate session list exposes active sessions. The connected QCM page offers a **Reprendre** action; it requests the next question and receives the same pending delivery.
- A submitted answer consumes the delivery. Only then can the next question be issued.

## Validation

The PostgreSQL integration test calls the next-question operation twice for one active session and asserts that both calls return the same delivery token and question. Existing answer idempotency, ownership and correction-secrecy tests remain in place.

## Scope

This stage does not change the Better Auth model, remove legacy Supabase RPCs, apply migrations to a real Neon project or deploy the application.
