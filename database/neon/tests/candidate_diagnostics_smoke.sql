\set ON_ERROR_STOP on
do $diagnostic_smoke$
declare
  candidate uuid := '10000000-0000-4000-8000-000000000001';
  other_candidate uuid := '10000000-0000-4000-8000-000000000002';
  preparation uuid;
  track_value text;
  diagnostic uuid := '30000000-0000-4000-8000-000000000001';
begin
  select id, track into preparation, track_value
  from app_private.candidate_preparations
  where candidate_id = candidate and status = 'active';
  if preparation is null then raise exception 'expected an active candidate preparation'; end if;

  insert into app_private.candidate_diagnostics
    (id, candidate_id, preparation_id, track, catalog_version, status)
  select diagnostic, candidate, preparation, track, '2026-12-04.1', 'in-progress'
  from app_private.candidate_preparations where id = preparation;

  insert into app_private.candidate_diagnostic_responses
    (diagnostic_id, candidate_id, chapter_id, self_assessment_level)
  values (diagnostic, candidate, 'SPV-INC-01', 'beginner');

  if (select count(*) from app_private.candidate_diagnostic_responses where diagnostic_id = diagnostic) <> 1 then
    raise exception 'diagnostic response was not persisted';
  end if;

  begin
    insert into app_private.candidate_diagnostics
      (id, candidate_id, preparation_id, track, catalog_version, status, completed_at)
    select '30000000-0000-4000-8000-000000000002', other_candidate, preparation, track, '2026-12-04.1', 'completed', now()
    from app_private.candidate_preparations where id = preparation;
    raise exception 'expected candidate/preparation ownership FK to reject cross-account diagnostic';
  exception when foreign_key_violation then null;
  end;

  update app_private.candidate_diagnostics
  set status = 'completed', completed_at = now(), updated_at = now()
  where id = diagnostic;

  begin
    update app_private.candidate_diagnostics
    set catalog_version = 'tampered'
    where id = diagnostic;
    raise exception 'expected completed diagnostic metadata to be immutable';
  exception when raise_exception then
    if sqlerrm = 'expected completed diagnostic metadata to be immutable' then raise; end if;
  end;

  begin
    delete from app_private.candidate_diagnostic_responses
    where diagnostic_id = diagnostic and candidate_id = candidate;
    raise exception 'expected completed diagnostic response deletion to be rejected';
  exception when raise_exception then
    if sqlerrm = 'expected completed diagnostic response deletion to be rejected' then raise; end if;
  end;

  begin
    insert into app_private.candidate_diagnostic_responses
      (diagnostic_id, candidate_id, chapter_id, self_assessment_level)
    values (diagnostic, candidate, 'SPV-INC-02', 'comfortable');
    raise exception 'expected completed diagnostic response to be immutable';
  exception when raise_exception then
    if sqlerrm = 'expected completed diagnostic response to be immutable' then raise; end if;
  end;

  insert into app_private.candidate_diagnostics
    (id, candidate_id, preparation_id, track, catalog_version, status)
  values ('30000000-0000-4000-8000-000000000003', candidate, preparation, track_value, '2026-12-04.1', 'in-progress');

  begin
    update app_private.candidate_diagnostic_responses
    set diagnostic_id = '30000000-0000-4000-8000-000000000003'
    where diagnostic_id = diagnostic and candidate_id = candidate;
    raise exception 'expected completed diagnostic response move to be rejected';
  exception when raise_exception then
    if sqlerrm = 'expected completed diagnostic response move to be rejected' then raise; end if;
  end;
end $diagnostic_smoke$;
