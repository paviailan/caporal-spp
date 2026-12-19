-- Initial candidate self-assessment diagnostic. This is declarative positioning,
-- deliberately distinct from measured mastery based on published QCM attempts.
alter table app_private.candidate_preparations
  add constraint candidate_preparations_id_candidate_track_unique
  unique (id, candidate_id, track);

create table app_private.candidate_diagnostics (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references app_private.candidate_profiles(id) on delete cascade,
  preparation_id uuid not null,
  track text not null references app_private.exam_tracks(id),
  catalog_version text not null check (length(btrim(catalog_version)) between 1 and 40),
  status text not null default 'in-progress' check (status in ('in-progress','completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint candidate_diagnostics_updated_after_created check (updated_at >= created_at),
  constraint candidate_diagnostics_completion_consistency check (
    (status = 'in-progress' and completed_at is null)
    or (status = 'completed' and completed_at is not null and completed_at >= created_at)
  ),
  unique (id, candidate_id),
  foreign key (preparation_id, candidate_id, track)
    references app_private.candidate_preparations(id, candidate_id, track) on delete cascade
);

create unique index candidate_diagnostics_one_active_idx
  on app_private.candidate_diagnostics(preparation_id)
  where status = 'in-progress';
create index candidate_diagnostics_candidate_history_idx
  on app_private.candidate_diagnostics(candidate_id, created_at desc);

create table app_private.candidate_diagnostic_responses (
  diagnostic_id uuid not null,
  candidate_id uuid not null,
  chapter_id text not null check (length(btrim(chapter_id)) between 1 and 128),
  self_assessment_level text not null
    check (self_assessment_level in ('not-started','beginner','developing','comfortable')),
  updated_at timestamptz not null default now(),
  primary key (diagnostic_id, chapter_id),
  foreign key (diagnostic_id, candidate_id)
    references app_private.candidate_diagnostics(id, candidate_id) on delete cascade
);

create index candidate_diagnostic_responses_candidate_idx
  on app_private.candidate_diagnostic_responses(candidate_id, diagnostic_id);

create function app_private.prevent_completed_diagnostic_mutation()
returns trigger language plpgsql as $$
begin
  if old.status = 'completed' then
    raise exception 'Completed candidate diagnostics are immutable';
  end if;
  return new;
end;
$$;

create trigger candidate_diagnostics_immutable_after_completion
before update on app_private.candidate_diagnostics
for each row execute function app_private.prevent_completed_diagnostic_mutation();

create function app_private.guard_candidate_diagnostic_response()
returns trigger language plpgsql as $$
declare
  diagnostic_status text;
  diagnostic_id_value uuid;
  candidate_id_value uuid;
begin
  -- UPDATE must protect both the source and destination diagnostic. Otherwise a
  -- response could be moved out of a completed diagnostic into an open one.
  if tg_op in ('UPDATE', 'DELETE') then
    select status into diagnostic_status
    from app_private.candidate_diagnostics
    where id = old.diagnostic_id and candidate_id = old.candidate_id
    for update;
    if diagnostic_status is distinct from 'in-progress' then
      raise exception 'Candidate diagnostic responses can only change while in progress';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  diagnostic_id_value := new.diagnostic_id;
  candidate_id_value := new.candidate_id;
  select status into diagnostic_status
  from app_private.candidate_diagnostics
  where id = diagnostic_id_value and candidate_id = candidate_id_value
  for update;
  if diagnostic_status is distinct from 'in-progress' then
    raise exception 'Candidate diagnostic responses can only change while in progress';
  end if;
  return new;
end;
$$;

create trigger candidate_diagnostic_responses_only_while_open
before insert or update or delete on app_private.candidate_diagnostic_responses
for each row execute function app_private.guard_candidate_diagnostic_response();

comment on table app_private.candidate_diagnostics is
  'Candidate self-reported initial positioning. Not an objective mastery or exam score.';
comment on table app_private.candidate_diagnostic_responses is
  'Self-assessment by pedagogical chapter. Immutable after diagnostic completion.';

revoke all on app_private.candidate_diagnostics from public;
revoke all on app_private.candidate_diagnostic_responses from public;
