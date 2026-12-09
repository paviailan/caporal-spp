-- Caporal SPP — candidate QCM practice persistence for Neon.
-- Standard PostgreSQL only. Requires Better Auth schema auth and migrations 0001 + 0002.
-- Correct answers remain server-only: candidate delivery queries must project options
-- without joining the correct_option_id column until an answer is submitted.

create table app_private.practice_sessions (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references auth."user"(id) on delete cascade,
  track_id text not null references app_private.exam_tracks(id),
  status text not null default 'active'
    check (status in ('active','completed','abandoned')),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint practice_sessions_completion_consistency check (
    (status = 'active' and completed_at is null)
    or (status in ('completed','abandoned') and completed_at is not null)
  ),
  unique (id, candidate_id, track_id)
);

create index practice_sessions_candidate_started_idx
  on app_private.practice_sessions(candidate_id, started_at desc);

create table app_private.issued_questions (
  id uuid primary key default gen_random_uuid(),
  delivery_token uuid not null default gen_random_uuid() unique,
  session_id uuid not null,
  candidate_id uuid not null,
  track_id text not null,
  question_id uuid not null,
  question_version integer not null,
  issued_at timestamptz not null default now(),
  consumed_at timestamptz,
  foreign key (session_id, candidate_id, track_id)
    references app_private.practice_sessions(id, candidate_id, track_id) on delete cascade,
  foreign key (question_id, track_id)
    references app_private.questions(id, track_id) on delete restrict,
  foreign key (question_id, question_version)
    references app_private.question_versions(question_id, version) on delete restrict,
  unique (session_id, question_id),
  unique (id, session_id, candidate_id, question_id, question_version)
);

create index issued_questions_candidate_session_idx
  on app_private.issued_questions(candidate_id, session_id, issued_at);

create table app_private.practice_attempts (
  id uuid primary key default gen_random_uuid(),
  issued_question_id uuid not null unique,
  session_id uuid not null,
  candidate_id uuid not null,
  question_id uuid not null,
  question_version integer not null,
  selected_option_id uuid not null,
  is_correct boolean not null,
  idempotency_key uuid not null,
  error_category text check (error_category is null or error_category in (
    'knowledge-gap','confusion','calculation','misreading','reasoning','rushed'
  )),
  answered_at timestamptz not null default now(),
  foreign key (issued_question_id, session_id, candidate_id, question_id, question_version)
    references app_private.issued_questions(id, session_id, candidate_id, question_id, question_version)
    on delete restrict,
  foreign key (selected_option_id, question_id, question_version)
    references app_private.question_options(id, question_id, version) on delete restrict,
  unique (candidate_id, idempotency_key),
  constraint practice_attempts_error_only_when_wrong check (
    error_category is null or is_correct = false
  )
);

create index practice_attempts_candidate_answered_idx
  on app_private.practice_attempts(candidate_id, answered_at desc);
create index practice_attempts_session_idx
  on app_private.practice_attempts(session_id, answered_at);

alter table app_private.question_reports
  add column issued_question_id uuid;

alter table app_private.question_reports
  add constraint question_reports_issued_question_fk
  foreign key (issued_question_id)
  references app_private.issued_questions(id) on delete restrict;

create unique index question_reports_one_per_delivery_idx
  on app_private.question_reports(issued_question_id, reporter_id)
  where issued_question_id is not null;

create index question_reports_candidate_history_idx
  on app_private.question_reports(reporter_id, created_at desc);

revoke all on all tables in schema app_private from public;
revoke all on all sequences in schema app_private from public;
