\set ON_ERROR_STOP on
do $$
declare
  candidate uuid := '11000000-0000-4000-8000-000000000001';
  other_candidate uuid := '11000000-0000-4000-8000-000000000002';
  prep uuid;
  sid uuid := '22000000-0000-4000-8000-000000000001';
  another uuid := '22000000-0000-4000-8000-000000000002';
  versions jsonb := '[{},{},{},{},{},{},{},{},{},{}]';
  snap jsonb;
begin
  select id into prep from app_private.candidate_preparations where candidate_id=candidate;
  snap := jsonb_build_object('id',sid::text,'track','external-classic','status','in-progress');
  begin
    insert into app_private.candidate_timed_practice(id,candidate_id,preparation_id,track_id,subject,status,started_at,session_snapshot,private_versions)
      values(sid,other_candidate,prep,'external-classic','reading','in-progress',now(),snap,versions);
    raise exception 'cross-candidate session accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into app_private.candidate_timed_practice(id,candidate_id,preparation_id,track_id,subject,status,started_at,session_snapshot,private_versions)
      values(sid,candidate,prep,'external-classic','reading','in-progress',now(),'{}',versions);
    raise exception 'invalid snapshot accepted';
  exception when check_violation then null;
  end;
  insert into app_private.candidate_timed_practice(id,candidate_id,preparation_id,track_id,subject,status,started_at,session_snapshot,private_versions)
    values(sid,candidate,prep,'external-classic','reading','in-progress',now(),snap,versions);
  begin
    insert into app_private.candidate_timed_practice(id,candidate_id,preparation_id,track_id,subject,status,started_at,session_snapshot,private_versions)
      values(another,candidate,prep,'external-classic','specialty','in-progress',now(),jsonb_set(snap,'{id}',to_jsonb(another::text)),versions);
    raise exception 'parallel session accepted';
  exception when unique_violation then null;
  end;
  begin
    update app_private.candidate_timed_practice set result_snapshot='{}' where id=sid;
    raise exception 'premature result accepted';
  exception when check_violation then null;
  end;
  update app_private.candidate_timed_practice set status='expired',session_snapshot=jsonb_set(snap,'{status}','"expired"'),result_snapshot='{}' where id=sid;
  insert into app_private.candidate_timed_practice(id,candidate_id,preparation_id,track_id,subject,status,started_at,session_snapshot,private_versions)
    values(another,candidate,prep,'external-classic','specialty','in-progress',now(),jsonb_set(snap,'{id}',to_jsonb(another::text)),versions);
end $$;
