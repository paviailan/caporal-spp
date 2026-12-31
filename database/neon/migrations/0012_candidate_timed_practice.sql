-- Non-official practice, deliberately not the diagnostic nor the official mock exam.
-- Apply manually only to an authorized isolated environment.
create table app_private.candidate_timed_practice (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references auth."user"(id) on delete cascade,
  preparation_id uuid not null,
  track_id text not null,
  subject text not null check (subject in ('reading','specialty')),
  status text not null check (status in ('in-progress','submitted','expired')),
  started_at timestamptz not null,
  session_snapshot jsonb not null check (jsonb_typeof(session_snapshot) = 'object'),
  private_versions jsonb not null check (jsonb_typeof(private_versions) = 'array' and jsonb_array_length(private_versions) = 10),
  result_snapshot jsonb,
  foreign key (preparation_id, candidate_id, track_id)
    references app_private.candidate_preparations(id,candidate_id,track) on delete cascade,
  check ((session_snapshot->>'id') is not distinct from id::text and (session_snapshot->>'track') is not distinct from track_id and (session_snapshot->>'status') is not distinct from status),
  check ((status = 'in-progress' and result_snapshot is null) or (status <> 'in-progress' and result_snapshot is not null))
);
create unique index candidate_timed_practice_active_idx
  on app_private.candidate_timed_practice(candidate_id, preparation_id) where status = 'in-progress';
create index candidate_timed_practice_history_idx
  on app_private.candidate_timed_practice(candidate_id, preparation_id, started_at desc, id);
comment on column app_private.candidate_timed_practice.private_versions is 'Server-only issued published versions. Never return the raw row.';
revoke all on table app_private.candidate_timed_practice from public;
