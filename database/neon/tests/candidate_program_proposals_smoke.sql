\set ON_ERROR_STOP on
insert into auth."user" (id, email) values
 ('12000000-0000-4000-8000-000000000001', 'programme-one@example.test');

insert into app_private.candidate_profiles (id, display_name) values
 ('12000000-0000-4000-8000-000000000001', 'Programme One');

insert into app_private.candidate_preparations (
 id, candidate_id, track, status, target_exam_date, weekly_availability, weekly_target_minutes
) values (
 '22000000-0000-4000-8000-000000000001',
 '12000000-0000-4000-8000-000000000001',
 'external-classic', 'active', '2027-06-30',
 '[{"weekday":1,"minutes":60}]'::jsonb, 60
);

insert into app_private.candidate_diagnostic_sessions
 (id, candidate_id, track_id, status, question_snapshot, result_snapshot, completed_at)
values (
 '32000000-0000-4000-8000-000000000001',
 '12000000-0000-4000-8000-000000000001',
 'external-classic', 'completed',
 '[{"id":"42000000-0000-4000-8000-000000000001"}]'::jsonb,
 '{"track":"external-classic","accuracyPercent":50,"objectives":[]}'::jsonb, now()
);

insert into app_private.candidate_program_proposals
 (id, candidate_id, preparation_id, diagnostic_session_id, track_id, program_snapshot)
values (
 '52000000-0000-4000-8000-000000000001',
 '12000000-0000-4000-8000-000000000001',
 '22000000-0000-4000-8000-000000000001',
 '32000000-0000-4000-8000-000000000001',
 'external-classic', '{"track":"external-classic","weeks":[]}'::jsonb
);

do $$
begin
  begin
    insert into app_private.candidate_program_proposals
      (candidate_id, preparation_id, diagnostic_session_id, track_id, program_snapshot)
    values (
      '12000000-0000-4000-8000-000000000001',
      '22000000-0000-4000-8000-000000000001',
      '32000000-0000-4000-8000-000000000001',
      'external-classic', '{"track":"external-classic","weeks":[]}'::jsonb
    );
    raise exception 'expected one-pending-proposal constraint to reject duplicate';
  exception when unique_violation then null;
  end;

  update app_private.candidate_program_proposals
     set status = 'approved', approved_at = now()
   where id = '52000000-0000-4000-8000-000000000001';

  if (select status from app_private.candidate_program_proposals
      where id = '52000000-0000-4000-8000-000000000001') <> 'approved' then
    raise exception 'candidate approval must persist';
  end if;

  insert into app_private.candidate_program_proposals
    (id, candidate_id, preparation_id, diagnostic_session_id, track_id, program_snapshot)
  values (
    '52000000-0000-4000-8000-000000000002',
    '12000000-0000-4000-8000-000000000001',
    '22000000-0000-4000-8000-000000000001',
    '32000000-0000-4000-8000-000000000001',
    'external-classic', '{"track":"external-classic","weeks":[]}'::jsonb
  );

  update app_private.candidate_program_proposals
     set status = 'superseded'
   where id = '52000000-0000-4000-8000-000000000001';
  update app_private.candidate_program_proposals
     set status = 'approved', approved_at = now()
   where id = '52000000-0000-4000-8000-000000000002';

  if (select status from app_private.candidate_program_proposals
      where id = '52000000-0000-4000-8000-000000000001') <> 'superseded'
    or (select approved_at from app_private.candidate_program_proposals
      where id = '52000000-0000-4000-8000-000000000001') is null then
    raise exception 'replaced programme must retain its approval timestamp';
  end if;
end $$;
