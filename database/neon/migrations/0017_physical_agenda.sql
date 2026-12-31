-- Optional personal scheduling, independent of the written programme.
-- Each change appends a revision; completed and cancelled slots are immutable.
create table app_private.candidate_physical_agenda_revisions (
  slot_id uuid not null,
  version integer not null check (version>=1),
  candidate_id uuid not null references auth."user"(id) on delete cascade,
  preparation_id uuid not null,
  track_id text not null,
  category text not null check (category in ('swim','endurance','ppa','technique','recovery')),
  scheduled_on date not null check (scheduled_on>='1900-01-01'::date),
  duration_minutes integer not null check (duration_minutes between 5 and 180),
  status text not null check (status in ('planned','completed','cancelled')),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(slot_id,version),
  foreign key(preparation_id,candidate_id,track_id)
    references app_private.candidate_preparations(id,candidate_id,track) on delete cascade
);
create index candidate_physical_agenda_scope_idx
  on app_private.candidate_physical_agenda_revisions(candidate_id,preparation_id,track_id,slot_id,version desc);
create index candidate_physical_agenda_history_idx
  on app_private.candidate_physical_agenda_revisions(candidate_id,preparation_id,track_id,recorded_at desc,slot_id,version desc);
revoke all on table app_private.candidate_physical_agenda_revisions from public;

create function app_private.guard_physical_agenda_revision() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare
  previous app_private.candidate_physical_agenda_revisions%rowtype;
  today date := (clock_timestamp() at time zone 'Europe/Paris')::date;
  pending_count integer;
  conflict_count integer;
begin
  if tg_op='UPDATE' then
    raise exception 'physical agenda revisions are immutable' using errcode='23514';
  end if;
  -- Same preparation lock as the application, including on direct inserts.
  perform 1 from app_private.candidate_preparations
    where id=new.preparation_id and candidate_id=new.candidate_id and track=new.track_id
      and status='active' and physical_preparation_enabled for update;
  if not found then
    raise exception 'physical agenda requires an enabled active preparation' using errcode='23514';
  end if;
  select * into previous from app_private.candidate_physical_agenda_revisions
    where slot_id=new.slot_id order by version desc limit 1;
  if found then
    if previous.candidate_id<>new.candidate_id or previous.preparation_id<>new.preparation_id or
       previous.track_id<>new.track_id or previous.version+1<>new.version or previous.status<>'planned' then
      raise exception 'invalid physical agenda revision lineage' using errcode='23514';
    end if;
    if new.status<>'planned' and (new.category,new.scheduled_on,new.duration_minutes) is distinct from
      (previous.category,previous.scheduled_on,previous.duration_minutes) then
      raise exception 'status revision cannot change planned values' using errcode='23514';
    end if;
  elsif new.version<>1 or new.status<>'planned' then
    raise exception 'first physical agenda revision must be planned' using errcode='23514';
  end if;
  if new.status='planned' then
    if new.scheduled_on<today or new.scheduled_on>today+180 then
      raise exception 'physical agenda date outside planning horizon' using errcode='23514';
    end if;
    with latest as (
      select distinct on (slot_id) slot_id,category,scheduled_on,status
        from app_private.candidate_physical_agenda_revisions
        where candidate_id=new.candidate_id and preparation_id=new.preparation_id and track_id=new.track_id
        order by slot_id,version desc
    )
    select count(*) filter(where status='planned' and slot_id<>new.slot_id),
           count(*) filter(where status='planned' and slot_id<>new.slot_id and category=new.category and scheduled_on=new.scheduled_on)
      into pending_count,conflict_count from latest;
    if pending_count>=60 or conflict_count>0 then
      raise exception 'physical agenda pending limit or duplicate category and date' using errcode='23514';
    end if;
  elsif new.status='completed' and new.scheduled_on>today then
    raise exception 'future physical agenda slot cannot be completed' using errcode='23514';
  end if;
  new.recorded_at=clock_timestamp();
  return new;
end $$;
create trigger guard_physical_agenda_revision before insert or update
  on app_private.candidate_physical_agenda_revisions
  for each row execute function app_private.guard_physical_agenda_revision();
