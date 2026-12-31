-- Timer companion for public external annales; no question text, answers or scores.
create table app_private.candidate_annale_practice(
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references auth."user"(id) on delete cascade,
  preparation_id uuid not null,
  track_id text not null,
  resource_id text not null check(length(resource_id) between 1 and 100),
  catalogue_version text not null,
  resource_snapshot jsonb not null check(jsonb_typeof(resource_snapshot)='object'),
  status text not null check(status in ('in-progress','submitted','expired')),
  started_at timestamptz not null,
  finished_at timestamptz,
  foreign key(preparation_id,candidate_id,track_id) references app_private.candidate_preparations(id,candidate_id,track) on delete cascade,
  check((resource_snapshot->>'id') is not distinct from resource_id),
  check((resource_snapshot->>'durationMinutes') is not distinct from '60'),
  check((resource_snapshot->>'part') is not null and
    ((track_id='external-classic' and resource_snapshot->>'part' in ('reading','maths'))
    or (track_id='external-spv' and resource_snapshot->>'part' in ('reading','spv')))),
  check((status='in-progress' and finished_at is null)
      or (status='submitted' and finished_at>=started_at and finished_at<started_at+interval '60 minutes')
      or (status='expired' and finished_at=started_at+interval '60 minutes')),
  check(status='in-progress' or finished_at is not null)
);
create unique index candidate_annale_practice_active_idx
  on app_private.candidate_annale_practice(candidate_id,preparation_id) where status='in-progress';
create index candidate_annale_practice_history_idx
  on app_private.candidate_annale_practice(candidate_id,preparation_id,track_id,started_at desc,id);
revoke all on table app_private.candidate_annale_practice from public;
create function app_private.guard_annale_practice_update() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
begin
  if old.status<>'in-progress' or new.status='in-progress' or
     (new.id,new.candidate_id,new.preparation_id,new.track_id,new.resource_id,new.catalogue_version,new.resource_snapshot,new.started_at)
      is distinct from
     (old.id,old.candidate_id,old.preparation_id,old.track_id,old.resource_id,old.catalogue_version,old.resource_snapshot,old.started_at) then
    raise exception 'annale practice snapshot or closed session is immutable' using errcode='23514';
  end if;
  return new;
end $$;
create trigger guard_annale_practice_update before update on app_private.candidate_annale_practice
  for each row execute function app_private.guard_annale_practice_update();
