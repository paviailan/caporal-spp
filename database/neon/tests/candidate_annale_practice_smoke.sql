\set ON_ERROR_STOP on
do $$
declare
 candidate uuid := '11000000-0000-4000-8000-000000000001';
 other_candidate uuid := '11000000-0000-4000-8000-000000000002';
 prep uuid;
 sid uuid := '27000000-0000-4000-8000-000000000001';
 sid2 uuid := '27000000-0000-4000-8000-000000000002';
 start_time timestamptz := clock_timestamp()-interval '61 minutes';
 snap jsonb := '{"id":"aura-2025-reading","part":"reading","durationMinutes":60}'::jsonb;
begin
 select id into prep from app_private.candidate_preparations where candidate_id=candidate and status='active';
 if prep is null then raise exception 'missing prep'; end if;
 begin
  insert into app_private.candidate_annale_practice(id,candidate_id,preparation_id,track_id,resource_id,catalogue_version,resource_snapshot,status,started_at)
   values(sid,other_candidate,prep,'external-classic','aura-2025-reading','2026-12-31.1',snap,'in-progress',start_time);
  raise exception 'cross candidate accepted';
 exception when foreign_key_violation then null; end;
 begin
  insert into app_private.candidate_annale_practice(id,candidate_id,preparation_id,track_id,resource_id,catalogue_version,resource_snapshot,status,started_at)
   values(sid,candidate,prep,'external-classic','aura-2025-spv','2026-12-31.1','{"id":"aura-2025-spv","part":"spv","durationMinutes":60}','in-progress',start_time);
  raise exception 'foreign track part accepted';
 exception when check_violation then null; end;
 insert into app_private.candidate_annale_practice(id,candidate_id,preparation_id,track_id,resource_id,catalogue_version,resource_snapshot,status,started_at)
   values(sid,candidate,prep,'external-classic','aura-2025-reading','2026-12-31.1',snap,'in-progress',start_time);
 begin
  insert into app_private.candidate_annale_practice(id,candidate_id,preparation_id,track_id,resource_id,catalogue_version,resource_snapshot,status,started_at)
   values(sid2,candidate,prep,'external-classic','aura-2025-reading','2026-12-31.1',snap,'in-progress',start_time);
  raise exception 'parallel active timer accepted';
 exception when unique_violation then null; end;
 begin
  update app_private.candidate_annale_practice set status='expired',finished_at=start_time+interval '59 minutes' where id=sid;
  raise exception 'inexact expiry accepted';
 exception when check_violation then null; end;
 begin
  update app_private.candidate_annale_practice set status='submitted',finished_at=start_time+interval '60 minutes' where id=sid;
  raise exception 'late submission accepted';
 exception when check_violation then null; end;
 begin
  update app_private.candidate_annale_practice set status='submitted',finished_at=start_time+interval '10 minutes',resource_id='different',resource_snapshot='{"id":"different","part":"reading","durationMinutes":60}' where id=sid;
  raise exception 'subject substitution accepted';
 exception when check_violation then null; end;
 update app_private.candidate_annale_practice set status='expired',finished_at=start_time+interval '60 minutes' where id=sid;
 begin
  update app_private.candidate_annale_practice set status='in-progress',finished_at=null where id=sid;
  raise exception 'reopening accepted';
 exception when check_violation then null; end;
 insert into app_private.candidate_annale_practice(id,candidate_id,preparation_id,track_id,resource_id,catalogue_version,resource_snapshot,status,started_at)
  values(sid2,candidate,prep,'external-classic','aura-2025-reading','2026-12-31.1',snap,'in-progress',start_time);
 update app_private.candidate_annale_practice set status='submitted',finished_at=start_time+interval '1 minute' where id=sid2;
 if (select count(*) from app_private.candidate_annale_practice where candidate_id=candidate and status in ('submitted','expired'))<>2 then raise exception 'history not preserved'; end if;
end $$;
