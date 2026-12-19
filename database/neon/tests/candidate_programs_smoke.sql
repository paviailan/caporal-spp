\set ON_ERROR_STOP on
do $$
declare
  candidate uuid := '10000000-0000-4000-8000-000000000001';
  other_candidate uuid := '10000000-0000-4000-8000-000000000002';
  preparation uuid;
  track_value text;
  diagnostic uuid := '30000000-0000-4000-8000-000000000001';
  active_diagnostic uuid := '30000000-0000-4000-8000-000000000003';
  first_program uuid := '40000000-0000-4000-8000-000000000001';
  second_program uuid := '40000000-0000-4000-8000-000000000002';
begin
  select id, track into preparation, track_value
  from app_private.candidate_preparations
  where candidate_id = candidate and status = 'active';
  if preparation is null then raise exception 'expected active preparation'; end if;

  insert into app_private.candidate_programs
    (id, candidate_id, preparation_id, diagnostic_id, track, plan_version,
     catalog_version, start_date, target_exam_date, status, program_payload)
  values (
    first_program, candidate, preparation, diagnostic, track_value, 1,
    '2026-12-04.1', '2026-12-14', '2027-06-20', 'proposed',
    jsonb_build_object('track', track_value, 'startDate', '2026-12-14',
      'examDate', '2027-06-20', 'generatedAtVersion', 1, 'weeks', '[]'::jsonb)
  );

  begin
    insert into app_private.candidate_programs
      (id, candidate_id, preparation_id, diagnostic_id, track, plan_version,
       catalog_version, start_date, target_exam_date, status, program_payload)
    values (
      '40000000-0000-4000-8000-000000000003', other_candidate, preparation, diagnostic, track_value, 99,
      '2026-12-04.1', '2026-12-14', '2027-06-20', 'rejected',
      jsonb_build_object('track', track_value, 'startDate', '2026-12-14',
        'examDate', '2027-06-20', 'generatedAtVersion', 99, 'weeks', '[]'::jsonb)
    );
    raise exception 'expected candidate/preparation ownership FK to reject programme';
  exception when foreign_key_violation then null;
  end;

  begin
    insert into app_private.candidate_programs
      (id, candidate_id, preparation_id, diagnostic_id, track, plan_version,
       catalog_version, start_date, target_exam_date, status, program_payload)
    values (
      '40000000-0000-4000-8000-000000000005', candidate, preparation, diagnostic, track_value, 2,
      '2026-12-04.1', '2026-12-14', '2027-06-20', 'proposed',
      jsonb_build_object('track', track_value, 'startDate', '2026-12-14',
        'examDate', '2027-06-20', 'generatedAtVersion', 2, 'weeks', '[]'::jsonb)
    );
    raise exception 'expected only one proposed programme per preparation';
  exception when unique_violation then null;
  end;

  update app_private.candidate_programs
  set status = 'approved', approved_at = now(), updated_at = now()
  where id = first_program;

  begin
    update app_private.candidate_programs
    set program_payload = '{"tampered":true}'::jsonb
    where id = first_program;
    raise exception 'expected approved programme snapshot to be immutable';
  exception when raise_exception then
    if sqlerrm = 'expected approved programme snapshot to be immutable' then raise; end if;
  end;

  begin
    insert into app_private.candidate_programs
      (id, candidate_id, preparation_id, diagnostic_id, track, plan_version,
       catalog_version, start_date, target_exam_date, status, program_payload, approved_at)
    values (
      '40000000-0000-4000-8000-000000000004', candidate, preparation, diagnostic, track_value, 2,
      '2026-12-04.1', '2026-12-14', '2027-06-20', 'approved',
      jsonb_build_object('track', track_value, 'startDate', '2026-12-14',
        'examDate', '2027-06-20', 'generatedAtVersion', 2, 'weeks', '[]'::jsonb), now()
    );
    raise exception 'expected only one approved programme per preparation';
  exception when unique_violation then null;
  end;

  update app_private.candidate_programs
  set status = 'archived', updated_at = now()
  where id = first_program;

  if (select count(*) from app_private.candidate_programs where preparation_id = preparation and status = 'archived' and approved_at is not null) <> 1 then
    raise exception 'archived programme approval history must be retained';
  end if;

  insert into app_private.candidate_programs
    (id, candidate_id, preparation_id, diagnostic_id, track, plan_version,
     catalog_version, start_date, target_exam_date, status, program_payload)
  values (
    second_program, candidate, preparation, diagnostic, track_value, 2,
    '2026-12-04.1', '2026-12-14', '2027-06-20', 'proposed',
    jsonb_build_object('track', track_value, 'startDate', '2026-12-14',
      'examDate', '2027-06-20', 'generatedAtVersion', 2, 'weeks', '[]'::jsonb)
  );

  update app_private.candidate_programs
  set status = 'approved', approved_at = now(), updated_at = now()
  where id = second_program;

  if (select count(*) from app_private.candidate_programs where preparation_id = preparation and status = 'approved') <> 1 then
    raise exception 'candidate must have exactly one approved programme';
  end if;

  begin
    insert into app_private.candidate_programs
      (id, candidate_id, preparation_id, diagnostic_id, track, plan_version,
       catalog_version, start_date, target_exam_date, status, program_payload)
    values (
      '40000000-0000-4000-8000-000000000006', candidate, preparation, active_diagnostic, track_value, 3,
      '2026-12-04.1', '2026-12-14', '2027-06-20', 'rejected',
      jsonb_build_object('track', track_value, 'startDate', '2026-12-14',
        'examDate', '2027-06-20', 'generatedAtVersion', 3, 'weeks', '[]'::jsonb)
    );
    raise exception 'expected in-progress diagnostic to be rejected for programme generation';
  exception when raise_exception then
    if sqlerrm = 'expected in-progress diagnostic to be rejected for programme generation' then raise; end if;
  end;
end $$;
