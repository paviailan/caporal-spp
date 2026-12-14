\set ON_ERROR_STOP on
do $$
declare
  candidate uuid := '10000000-0000-4000-8000-000000000001';
  other_candidate uuid := '10000000-0000-4000-8000-000000000002';
  program uuid := '40000000-0000-4000-8000-000000000002';
begin
  insert into app_private.candidate_program_session_states
    (program_id, candidate_id, session_id, original_date, scheduled_date, title, session_type, duration_minutes)
  values
    (program, candidate, 'SESSION-SMOKE-01', '2026-12-15', '2026-12-15', 'QCM de vérification', 'learning', 45);

  begin
    insert into app_private.candidate_program_session_states
      (program_id, candidate_id, session_id, original_date, scheduled_date, title, session_type, duration_minutes)
    values
      (program, other_candidate, 'SESSION-SMOKE-02', '2026-12-15', '2026-12-15', 'Autre compte', 'learning', 45);
    raise exception 'expected candidate/program ownership FK to reject state';
  exception when foreign_key_violation then null;
  end;

  update app_private.candidate_program_session_states
  set status = 'missed', updated_at = now(), version = version + 1
  where program_id = program and candidate_id = candidate and session_id = 'SESSION-SMOKE-01';

  update app_private.candidate_program_session_states
  set status = 'completed', actual_duration_minutes = 40, completed_at = now(), updated_at = now(), version = version + 1
  where program_id = program and candidate_id = candidate and session_id = 'SESSION-SMOKE-01';

  if (select status from app_private.candidate_program_session_states where program_id = program and session_id = 'SESSION-SMOKE-01') <> 'completed' then
    raise exception 'missed session should be recoverable as completed';
  end if;

  begin
    update app_private.candidate_program_session_states
    set status = 'missed', completed_at = null, actual_duration_minutes = null, updated_at = now()
    where program_id = program and candidate_id = candidate and session_id = 'SESSION-SMOKE-01';
    raise exception 'expected completed session to be immutable';
  exception when raise_exception then
    if sqlerrm = 'expected completed session to be immutable' then raise; end if;
  end;

  if (select actual_duration_minutes from app_private.candidate_program_session_states where program_id = program and session_id = 'SESSION-SMOKE-01') <> 40 then
    raise exception 'actual duration must be retained';
  end if;
end $$;
