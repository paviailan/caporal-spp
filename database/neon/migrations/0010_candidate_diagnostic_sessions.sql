-- Persist the initial candidate diagnostic independently from ordinary QCM practice.
-- Apply manually after Neon migrations 0001–0009. Never apply automatically.

create table app_private.candidate_diagnostic_sessions (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references auth."user"(id) on delete cascade,
  track_id text not null references app_private.exam_tracks(id),
  status text not null default 'active'
    check (status in ('active','completed','abandoned')),
  question_snapshot jsonb not null
    check (jsonb_typeof(question_snapshot) = 'array'
      and jsonb_array_length(question_snapshot) between 1 and 100),
  result_snapshot jsonb,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint candidate_diagnostic_completion_consistency check (
    (status = 'active' and completed_at is null and result_snapshot is null)
    or (status = 'completed' and completed_at is not null and result_snapshot is not null)
    or (status = 'abandoned' and completed_at is not null and result_snapshot is null)
  ),
  unique (id, candidate_id, track_id)
);

-- A candidate may resume one active diagnostic, never create parallel active diagnostics.
create unique index candidate_diagnostic_one_active_idx
  on app_private.candidate_diagnostic_sessions(candidate_id)
  where status = 'active';
create index candidate_diagnostic_candidate_started_idx
  on app_private.candidate_diagnostic_sessions(candidate_id, started_at desc);

create table app_private.candidate_diagnostic_answers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  candidate_id uuid not null,
  track_id text not null,
  question_id uuid not null,
  question_version integer not null check (question_version > 0),
  selected_option_id uuid not null,
  answered_at timestamptz not null default now(),
  foreign key (session_id, candidate_id, track_id)
    references app_private.candidate_diagnostic_sessions(id, candidate_id, track_id) on delete cascade,
  foreign key (question_id, track_id)
    references app_private.questions(id, track_id) on delete restrict,
  foreign key (question_id, question_version)
    references app_private.question_versions(question_id, version) on delete restrict,
  foreign key (selected_option_id, question_id, question_version)
    references app_private.question_options(id, question_id, version) on delete restrict,
  unique (session_id, question_id)
);

create index candidate_diagnostic_answers_candidate_idx
  on app_private.candidate_diagnostic_answers(candidate_id, answered_at desc);
create index candidate_diagnostic_answers_session_idx
  on app_private.candidate_diagnostic_answers(session_id, answered_at);

comment on table app_private.candidate_diagnostic_sessions is
  'Initial diagnostic snapshots, isolated from practice_sessions and practice_attempts.';
comment on column app_private.candidate_diagnostic_sessions.question_snapshot is
  'Server-only immutable question/version snapshot including answer keys; never expose this JSON to candidates.';
comment on table app_private.candidate_diagnostic_answers is
  'Candidate answers to the initial diagnostic; intentionally excluded from QCM practice progress.';

revoke all on table app_private.candidate_diagnostic_sessions from public;
revoke all on table app_private.candidate_diagnostic_answers from public;
