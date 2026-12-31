\set ON_ERROR_STOP on
do $$
declare
  candidate uuid := '11000000-0000-4000-8000-000000000001';
  other_candidate uuid := '11000000-0000-4000-8000-000000000002';
  prep uuid;
  sid uuid := '24000000-0000-4000-8000-000000000001';
begin
  select id into prep from app_private.candidate_preparations where candidate_id=candidate;
  begin
    insert into app_private.candidate_physical_measurements(id,candidate_id,preparation_id,track_id,kind,performed_on,value_a,value_b)
      values(sid,other_candidate,prep,'external-classic','swim','2026-12-31',48,0);
    raise exception 'cross candidate accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into app_private.candidate_physical_measurements(id,candidate_id,preparation_id,track_id,kind,performed_on,value_a,value_b)
      values(sid,candidate,prep,'external-classic','ppa','2026-12-31',4,1);
    raise exception 'impossible combination accepted';
  exception when check_violation then null;
  end;
  insert into app_private.candidate_physical_measurements(id,candidate_id,preparation_id,track_id,kind,performed_on,value_a,value_b)
    values(sid,candidate,prep,'external-classic','swim','2026-12-31',48,0);
  begin
    insert into app_private.candidate_physical_measurements(candidate_id,preparation_id,track_id,kind,performed_on,value_a,value_b)
      values(candidate,prep,'external-classic','swim','2026-12-31',48,0);
    raise exception 'duplicate accepted';
  exception when unique_violation then null;
  end;
  insert into app_private.candidate_physical_measurements(candidate_id,preparation_id,track_id,kind,performed_on,value_a,value_b)
    values(candidate,prep,'external-classic','ppa','2026-12-31',5,9),(candidate,prep,'external-classic','luc-leger','2026-12-31',10,30);
end $$;
