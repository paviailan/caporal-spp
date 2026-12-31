\set ON_ERROR_STOP on
do $$
declare
  candidate uuid := '11000000-0000-4000-8000-000000000001';
  other_candidate uuid := '11000000-0000-4000-8000-000000000002';
  prep uuid; tr text; today date := (clock_timestamp() at time zone 'Europe/Paris')::date;
  original_enabled boolean;
  slot uuid := '25000000-0000-4000-8000-000000000001';
  next_slot uuid := '25000000-0000-4000-8000-000000000002';
begin
  select id,track,physical_preparation_enabled into prep,tr,original_enabled from app_private.candidate_preparations where candidate_id=candidate and status='active';
  if prep is null then raise exception 'missing fixture preparation'; end if;
  update app_private.candidate_preparations set physical_preparation_enabled=false where id=prep;
  begin
    insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
      values(slot,1,candidate,prep,tr,'swim',today,20,'planned');
    raise exception 'disabled preparation insert accepted';
  exception when check_violation then null; end;
  update app_private.candidate_preparations set physical_preparation_enabled=true where id=prep;
  begin
    insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
      values(slot,1,other_candidate,prep,tr,'swim',today,20,'planned');
    raise exception 'cross-candidate insert accepted';
  exception when check_violation or foreign_key_violation then null; end;
  begin
    insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
      values(slot,2,candidate,prep,tr,'swim',today,20,'planned');
    raise exception 'missing base accepted';
  exception when check_violation then null; end;
  begin
    insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
      values(slot,1,candidate,prep,tr,'swim',today+181,20,'planned');
    raise exception 'date outside horizon accepted';
  exception when check_violation then null; end;
  insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
    values(slot,1,candidate,prep,tr,'swim',today+2,20,'planned');
  begin
    insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
      values(next_slot,1,candidate,prep,tr,'swim',today+2,30,'planned');
    raise exception 'duplicate pending category/date accepted';
  exception when check_violation then null; end;
  begin
    insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
      values(slot,2,candidate,prep,tr,'swim',today+2,20,'completed');
    raise exception 'future completion accepted';
  exception when check_violation then null; end;
  begin
    update app_private.candidate_physical_agenda_revisions set duration_minutes=25 where slot_id=slot and version=1;
    raise exception 'immutable update accepted';
  exception when check_violation then null; end;
  insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
    values(slot,2,candidate,prep,tr,'endurance',today,35,'planned');
  begin
    insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
      values(slot,4,candidate,prep,tr,'endurance',today,35,'completed');
    raise exception 'skipped version accepted';
  exception when check_violation then null; end;
  begin
    insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
      values(slot,3,candidate,prep,tr,'endurance',today,40,'completed');
    raise exception 'status revision changing duration accepted';
  exception when check_violation then null; end;
  insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
    values(slot,3,candidate,prep,tr,'endurance',today,35,'completed');
  begin
    insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
      values(slot,4,candidate,prep,tr,'endurance',today,35,'planned');
    raise exception 'closed slot reopened';
  exception when check_violation then null; end;
  insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
    values(next_slot,1,candidate,prep,tr,'swim',today+2,20,'planned');
  insert into app_private.candidate_physical_agenda_revisions(slot_id,version,candidate_id,preparation_id,track_id,category,scheduled_on,duration_minutes,status)
    values(next_slot,2,candidate,prep,tr,'swim',today+2,20,'cancelled');
  if (select count(*) from app_private.candidate_physical_agenda_revisions where slot_id=slot)<>3 or
     (select duration_minutes from app_private.candidate_physical_agenda_revisions where slot_id=slot and version=1)<>20 then
    raise exception 'history was not preserved';
  end if;
  update app_private.candidate_preparations set physical_preparation_enabled=original_enabled where id=prep;
end $$;
