\set ON_ERROR_STOP on
insert into auth."user" (id, email) values
 ('11000000-0000-4000-8000-000000000001', 'diagnostic-one@example.test'),
 ('11000000-0000-4000-8000-000000000002', 'diagnostic-two@example.test');

insert into app_private.candidate_profiles (id, display_name) values
 ('11000000-0000-4000-8000-000000000001', 'Diagnostic One'),
 ('11000000-0000-4000-8000-000000000002', 'Diagnostic Two');

insert into app_private.candidate_preparations (
 candidate_id, track, weekly_availability, weekly_target_minutes
) values (
 '11000000-0000-4000-8000-000000000001', 'external-classic',
 '[{"weekday":1,"minutes":60}]'::jsonb, 60
);

insert into app_private.candidate_diagnostic_sessions
 (id, candidate_id, track_id, question_snapshot)
values (
 '21000000-0000-4000-8000-000000000001',
 '11000000-0000-4000-8000-000000000001',
 'external-classic',
 '[{"id":"31000000-0000-4000-8000-000000000001","version":1,"track":"external-classic","chapterId":"MATH-01","objectiveId":"MATH-01-OBJ-01","difficulty":1,"prompt":"Question ?","options":[{"id":"41000000-0000-4000-8000-000000000001","text":"A"},{"id":"41000000-0000-4000-8000-000000000002","text":"B"}],"correctOptionId":"41000000-0000-4000-8000-000000000001","explanation":"Explication serveur."}]'::jsonb
);

do $$
begin
  begin
    insert into app_private.candidate_diagnostic_sessions
      (candidate_id, track_id, question_snapshot)
    values (
      '11000000-0000-4000-8000-000000000001', 'external-classic',
      '[{"id":"31000000-0000-4000-8000-000000000002"}]'::jsonb
    );
    raise exception 'expected one-active-diagnostic constraint to reject parallel session';
  exception when unique_violation then
    null;
  end;

  if (select count(*) from app_private.candidate_diagnostic_sessions
      where candidate_id = '11000000-0000-4000-8000-000000000002') <> 0 then
    raise exception 'diagnostic session must not leak to another candidate';
  end if;

  update app_private.candidate_diagnostic_sessions
     set status = 'completed', result_snapshot = '{"accuracyPercent":100}'::jsonb,
         completed_at = now()
   where id = '21000000-0000-4000-8000-000000000001';

  if (select status from app_private.candidate_diagnostic_sessions
      where id = '21000000-0000-4000-8000-000000000001') <> 'completed' then
    raise exception 'diagnostic completion must persist';
  end if;
end $$;

-- 0011: legacy sessions are readable but unbound; new evidence is scoped to
-- the specific preparation, candidate, track and catalogue.
do $$
declare
  candidate uuid := '11000000-0000-4000-8000-000000000001';
  other_candidate uuid := '11000000-0000-4000-8000-000000000002';
  prep uuid;
  new_session uuid := '21000000-0000-4000-8000-000000000003';
begin
  select id into prep from app_private.candidate_preparations where candidate_id = candidate;
  if (select preparation_id from app_private.candidate_diagnostic_sessions
      where id = '21000000-0000-4000-8000-000000000001') is not null then
    raise exception 'legacy session must not be assigned to a guessed preparation';
  end if;
  begin
    insert into app_private.candidate_diagnostic_sessions(candidate_id, track_id, preparation_id, catalog_version, question_snapshot)
    values (other_candidate, 'external-classic', prep, 'v1', '[{}]'::jsonb);
    raise exception 'cross-candidate preparation link accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into app_private.candidate_diagnostic_sessions(candidate_id, track_id, preparation_id, catalog_version, question_snapshot)
    values (candidate, 'external-spv', prep, 'v1', '[{}]'::jsonb);
    raise exception 'cross-track preparation link accepted';
  exception when foreign_key_violation then null;
  end;
  begin
    insert into app_private.candidate_diagnostic_sessions(candidate_id, track_id, preparation_id, question_snapshot)
    values (candidate, 'external-classic', prep, '[{}]'::jsonb);
    raise exception 'unversioned preparation link accepted';
  exception when check_violation then null;
  end;
  insert into app_private.candidate_diagnostic_sessions(id, candidate_id, track_id, preparation_id, catalog_version, question_snapshot)
  values (new_session, candidate, 'external-classic', prep, 'v1', '[{}]'::jsonb);
  if not exists (select 1 from app_private.candidate_diagnostic_sessions where id = new_session
      and preparation_id = prep and catalog_version = 'v1') then
    raise exception 'scoped session was not persisted';
  end if;
end $$;
