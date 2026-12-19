-- Keep at most one unanswered question delivery per candidate practice session.
-- This allows a candidate to resume the exact pending question after a page reload.
create unique index issued_questions_one_pending_per_session_idx
  on app_private.issued_questions(session_id)
  where consumed_at is null;
