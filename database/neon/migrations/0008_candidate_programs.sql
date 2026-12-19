-- Candidate-owned initial programme proposals and explicit approval history.
alter table app_private.candidate_diagnostics
  add constraint candidate_diagnostics_program_owner_key
  unique (id, candidate_id, preparation_id, track);

create table app_private.candidate_programs (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references app_private.candidate_profiles(id) on delete cascade,
  preparation_id uuid not null,
  diagnostic_id uuid not null,
  track text not null references app_private.exam_tracks(id),
  plan_version integer not null check (plan_version > 0),
  catalog_version text not null check (length(btrim(catalog_version)) between 1 and 40),
  start_date date not null,
  target_exam_date date not null,
  status text not null default 'proposed'
    check (status in ('proposed','approved','rejected','archived')),
  program_payload jsonb not null
    check (jsonb_typeof(program_payload) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  approved_at timestamptz,
  constraint candidate_programs_dates_check check (target_exam_date > start_date),
  constraint candidate_programs_payload_track_check check (program_payload ->> 'track' = track),
  constraint candidate_programs_payload_start_check check (program_payload ->> 'startDate' = start_date::text),
  constraint candidate_programs_payload_exam_check check (program_payload ->> 'examDate' = target_exam_date::text),
  constraint candidate_programs_payload_version_check check (program_payload ->> 'generatedAtVersion' = plan_version::text),
  constraint candidate_programs_updated_after_created check (updated_at >= created_at),
  constraint candidate_programs_approval_consistency check (
    (status in ('approved','archived') and approved_at is not null)
    or (status in ('proposed','rejected') and approved_at is null)
  ),
  unique (preparation_id, plan_version),
  foreign key (preparation_id, candidate_id, track)
    references app_private.candidate_preparations(id, candidate_id, track) on delete cascade,
  foreign key (diagnostic_id, candidate_id, preparation_id, track)
    references app_private.candidate_diagnostics(id, candidate_id, preparation_id, track) on delete restrict
);

create unique index candidate_programs_one_proposal_idx
  on app_private.candidate_programs(preparation_id) where status = 'proposed';
create unique index candidate_programs_one_approved_idx
  on app_private.candidate_programs(preparation_id) where status = 'approved';
create index candidate_programs_candidate_history_idx
  on app_private.candidate_programs(candidate_id, preparation_id, plan_version desc);


create function app_private.require_completed_candidate_program_diagnostic()
returns trigger language plpgsql as $program_diagnostic$
declare
  diagnostic_candidate_id uuid;
  diagnostic_preparation_id uuid;
  diagnostic_track text;
  diagnostic_status text;
  diagnostic_catalog_version text;
begin
  select candidate_id, preparation_id, track, status, catalog_version
    into diagnostic_candidate_id, diagnostic_preparation_id, diagnostic_track,
         diagnostic_status, diagnostic_catalog_version
  from app_private.candidate_diagnostics
  where id = new.diagnostic_id
  for update;

  -- Let the composite FK report missing or cross-owner references.
  if not found
    or diagnostic_candidate_id is distinct from new.candidate_id
    or diagnostic_preparation_id is distinct from new.preparation_id
    or diagnostic_track is distinct from new.track then
    return new;
  end if;
  if diagnostic_status is distinct from 'completed' then
    raise exception 'Candidate programme requires a completed diagnostic';
  end if;
  if diagnostic_catalog_version is distinct from new.catalog_version then
    raise exception 'Candidate programme catalogue version must match its diagnostic';
  end if;
  return new;
end;
$program_diagnostic$;

create trigger candidate_programs_require_completed_diagnostic
before insert on app_private.candidate_programs
for each row execute function app_private.require_completed_candidate_program_diagnostic();

create function app_private.guard_candidate_program_history()
returns trigger language plpgsql as $$
begin
  if new.program_payload is distinct from old.program_payload
    or new.candidate_id is distinct from old.candidate_id
    or new.preparation_id is distinct from old.preparation_id
    or new.diagnostic_id is distinct from old.diagnostic_id
    or new.track is distinct from old.track
    or new.plan_version is distinct from old.plan_version
    or new.catalog_version is distinct from old.catalog_version
    or new.start_date is distinct from old.start_date
    or new.target_exam_date is distinct from old.target_exam_date
    or new.created_at is distinct from old.created_at then
    raise exception 'Candidate programme snapshots are immutable';
  end if;
  if old.status = 'proposed' and new.status not in ('approved','rejected') then
    raise exception 'Proposed candidate programmes can only be approved or rejected';
  end if;
  if old.status = 'approved' and new.status <> 'archived' then
    raise exception 'Approved candidate programmes can only be archived';
  end if;
  if old.approved_at is not null and new.approved_at is distinct from old.approved_at then
    raise exception 'Candidate programme approval timestamp is immutable';
  end if;
  if new.updated_at < old.updated_at then
    raise exception 'Candidate programme updated_at cannot move backwards';
  end if;
  if old.status in ('rejected','archived') then
    raise exception 'Rejected or archived candidate programmes are immutable';
  end if;
  return new;
end;
$$;

create trigger candidate_programs_immutable_snapshots
before update on app_private.candidate_programs
for each row execute function app_private.guard_candidate_program_history();

comment on table app_private.candidate_programs is
  'Deterministic candidate programme snapshots. Proposed programmes require explicit candidate approval before activation.';
comment on column app_private.candidate_programs.program_payload is
  'Immutable JSON snapshot returned by the deterministic initial programme generator.';

revoke all on app_private.candidate_programs from public;

revoke all on function app_private.require_completed_candidate_program_diagnostic() from public;
revoke all on function app_private.guard_candidate_program_history() from public;
