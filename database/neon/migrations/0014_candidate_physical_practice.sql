-- Optional self-declared training observations, not official marks or medical records.
create table app_private.candidate_physical_measurements (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references auth."user"(id) on delete cascade,
  preparation_id uuid not null,
  track_id text not null,
  kind text not null check (kind in ('swim','ppa','luc-leger')),
  performed_on date not null check (performed_on>='1900-01-01'::date),
  value_a integer not null,
  value_b integer not null,
  recorded_at timestamptz not null default clock_timestamp(),
  foreign key (preparation_id,candidate_id,track_id)
    references app_private.candidate_preparations(id,candidate_id,track) on delete cascade,
  check ((kind='swim' and value_a between 10 and 600 and value_b=0) or
    (kind='ppa' and value_a between 0 and 5 and value_b between 0 and 15 and (value_a=5 or value_b=0)) or
    (kind='luc-leger' and value_a between 0 and 25 and value_b between 0 and 59)),
  unique (candidate_id,preparation_id,track_id,kind,performed_on,value_a,value_b)
);
create index candidate_physical_measurements_history_idx
  on app_private.candidate_physical_measurements(candidate_id,preparation_id,performed_on desc,recorded_at desc,id);
revoke all on table app_private.candidate_physical_measurements from public;
