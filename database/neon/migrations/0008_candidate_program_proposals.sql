-- Persist generated study programmes as candidate-reviewed proposals.
-- Apply manually after Neon migrations 0001–0007. Never apply automatically.

create table app_private.candidate_program_proposals (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references app_private.candidate_profiles(id) on delete cascade,
  preparation_id uuid not null references app_private.candidate_preparations(id) on delete cascade,
  diagnostic_session_id uuid not null,
  track_id text not null references app_private.exam_tracks(id),
  status text not null default 'pending_approval'
    check (status in ('pending_approval','approved','superseded')),
  program_snapshot jsonb not null
    check (jsonb_typeof(program_snapshot) = 'object'),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  foreign key (diagnostic_session_id, candidate_id, track_id)
    references app_private.candidate_diagnostic_sessions(id, candidate_id, track_id) on delete restrict,
  constraint candidate_program_approval_consistency check (
    (status = 'approved' and approved_at is not null)
    or (status = 'pending_approval' and approved_at is null)
    or status = 'superseded'
  )
);

create unique index candidate_program_one_pending_idx
  on app_private.candidate_program_proposals(candidate_id)
  where status = 'pending_approval';
create unique index candidate_program_one_approved_per_preparation_idx
  on app_private.candidate_program_proposals(preparation_id)
  where status = 'approved';
create index candidate_program_candidate_created_idx
  on app_private.candidate_program_proposals(candidate_id, created_at desc);

comment on table app_private.candidate_program_proposals is
  'Immutable generated programme snapshots; candidates must explicitly approve a proposal before it becomes active.';
comment on column app_private.candidate_program_proposals.program_snapshot is
  'Deterministic programme draft snapshot generated from the candidate preparation and completed initial diagnostic.';

revoke all on table app_private.candidate_program_proposals from public;
