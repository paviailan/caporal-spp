-- Per-session execution status for the currently approved candidate programme.
alter table app_private.candidate_programs
  add constraint candidate_programs_id_candidate_unique unique (id, candidate_id);

create table app_private.candidate_program_session_states (
  program_id uuid not null,
  candidate_id uuid not null,
  session_id text not null check (length(btrim(session_id)) between 1 and 128),
  original_date date not null,
  scheduled_date date not null,
  title text not null check (length(btrim(title)) between 1 and 240),
  session_type text not null check (session_type in ('learning','practice','review','mock-exam','oral-practice')),
  duration_minutes integer not null check (duration_minutes between 1 and 480),
  status text not null default 'pending' check (status in ('pending','completed','missed','skipped')),
  actual_duration_minutes integer check (actual_duration_minutes between 1 and 480),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  version integer not null default 1 check (version > 0),
  primary key (program_id, session_id),
  foreign key (program_id, candidate_id)
    references app_private.candidate_programs(id, candidate_id) on delete cascade,
  constraint candidate_program_session_completion_consistency check (
    (status = 'completed' and completed_at is not null and actual_duration_minutes is not null)
    or (status <> 'completed' and completed_at is null and actual_duration_minutes is null)
  )
);

create index candidate_program_session_candidate_schedule_idx
  on app_private.candidate_program_session_states(candidate_id, scheduled_date, status);
create index candidate_program_session_program_status_idx
  on app_private.candidate_program_session_states(program_id, status);

create function app_private.require_approved_candidate_program_session()
returns trigger language plpgsql as $
declare
  programme_status text;
begin
  select status into programme_status
  from app_private.candidate_programs
  where id = new.program_id and candidate_id = new.candidate_id
  for update;
  if programme_status is distinct from 'approved' then
    raise exception 'Session states can only be created for an approved candidate programme';
  end if;
  return new;
end;
$;

create trigger candidate_program_session_states_only_for_approved_program
before insert on app_private.candidate_program_session_states
for each row execute function app_private.require_approved_candidate_program_session();

create function app_private.guard_candidate_program_session_state()
returns trigger language plpgsql as $
declare
  programme_status text;
begin
  select status into programme_status
  from app_private.candidate_programs
  where id = old.program_id and candidate_id = old.candidate_id
  for update;
  if programme_status is distinct from 'approved' then
    raise exception 'Archived candidate programme sessions are immutable';
  end if;
  if new.program_id is distinct from old.program_id
    or new.candidate_id is distinct from old.candidate_id
    or new.session_id is distinct from old.session_id
    or new.original_date is distinct from old.original_date
    or new.scheduled_date is distinct from old.scheduled_date
    or new.title is distinct from old.title
    or new.session_type is distinct from old.session_type
    or new.duration_minutes is distinct from old.duration_minutes then
    raise exception 'Candidate programme session snapshots are immutable';
  end if;
  if old.status in ('completed','skipped') then
    raise exception 'Completed or skipped candidate sessions are immutable';
  end if;
  if old.status = 'pending' and new.status not in ('completed','missed','skipped') then
    raise exception 'Pending candidate sessions can only be completed, missed or skipped';
  end if;
  if old.status = 'missed' and new.status not in ('completed','skipped') then
    raise exception 'Missed candidate sessions can only be completed later or skipped';
  end if;
  return new;
end;
$$;

create trigger candidate_program_session_state_transitions
before update on app_private.candidate_program_session_states
for each row execute function app_private.guard_candidate_program_session_state();

comment on table app_private.candidate_program_session_states is
  'Candidate execution state for immutable sessions in an approved programme. Missed sessions are not automatically rescheduled.';
revoke all on app_private.candidate_program_session_states from public;
