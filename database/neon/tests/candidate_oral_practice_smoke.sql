\set ON_ERROR_STOP on
do $$
declare
  candidate uuid := '11000000-0000-4000-8000-000000000001';
  other_candidate uuid := '11000000-0000-4000-8000-000000000002';
  prep uuid;
  sid uuid := '23000000-0000-4000-8000-000000000001';
  started timestamptz := '2026-12-31 09:00:00+00';
begin
  select id into prep from app_private.candidate_preparations where candidate_id=candidate;
  begin
    insert into app_private.candidate_oral_practice(id,candidate_id,preparation_id,track_id,status,guide_version,topic_snapshot,started_at)
      values(sid,other_candidate,prep,'external-classic','in-progress','v1','{}',started);
    raise exception 'cross-candidate session accepted';
  exception when foreign_key_violation then null;
  end;
  insert into app_private.candidate_oral_practice(id,candidate_id,preparation_id,track_id,status,guide_version,topic_snapshot,started_at)
    values(sid,candidate,prep,'external-classic','in-progress','v1','{}',started);
  begin
    insert into app_private.candidate_oral_practice(candidate_id,preparation_id,track_id,status,guide_version,topic_snapshot,started_at)
      values(candidate,prep,'external-classic','in-progress','v1','{}',started);
    raise exception 'parallel active session accepted';
  exception when unique_violation then null;
  end;
  begin
    update app_private.candidate_oral_practice set self_assessment='{}',assessed_at=started+interval '1 minute' where id=sid;
    raise exception 'premature assessment accepted';
  exception when check_violation then null;
  end;
  begin
    update app_private.candidate_oral_practice set presentation_finished_at=started+interval '6 minutes' where id=sid;
    raise exception 'invalid presentation duration accepted';
  exception when check_violation then null;
  end;
  update app_private.candidate_oral_practice set status='expired',finished_at=started+interval '15 minutes' where id=sid;
  begin
    update app_private.candidate_oral_practice set self_assessment='{"presentation":"free text","motivation":"developing","aptitude":"comfortable","environment":"work-on"}',assessed_at=started+interval '16 minutes' where id=sid;
    raise exception 'arbitrary text accepted';
  exception when check_violation then null;
  end;
  update app_private.candidate_oral_practice set self_assessment='{"presentation":"work-on","motivation":"developing","aptitude":"comfortable","environment":"work-on"}',assessed_at=started+interval '16 minutes' where id=sid;
end $$;
