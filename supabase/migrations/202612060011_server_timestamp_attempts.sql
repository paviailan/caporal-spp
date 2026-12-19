-- Do not trust candidate-provided answer timestamps. The database clock is
-- authoritative for attempt ordering and learning analytics.

create or replace function public.grade_practice_attempt_from_answer_key()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  issued public.issued_questions%rowtype;
  expected_option_id uuid;
  active_session boolean;
begin
  select *
    into issued
  from public.issued_questions iq
  where iq.id = new.issued_question_id
  for update;

  if not found then
    raise exception 'Question delivery does not exist';
  end if;

  if issued.consumed_at is not null then
    raise exception 'Question delivery has already been consumed';
  end if;

  if new.session_id <> issued.session_id
    or new.candidate_id <> issued.candidate_id
    or new.question_id <> issued.question_id
    or new.question_version <> issued.question_version then
    raise exception 'Attempt does not match the exact issued question';
  end if;

  select (ps.status = 'active')
    into active_session
  from public.practice_sessions ps
  where ps.id = issued.session_id
    and ps.candidate_id = issued.candidate_id;

  if active_session is distinct from true then
    raise exception 'Practice session is not active';
  end if;

  select qv.correct_option_id
    into expected_option_id
  from public.question_versions qv
  where qv.question_id = issued.question_id
    and qv.version = issued.question_version;

  if not found then
    raise exception 'Issued question version does not exist';
  end if;

  if not exists (
    select 1
    from public.question_options qo
    where qo.id = new.selected_option_id
      and qo.question_id = issued.question_id
      and qo.version = issued.question_version
  ) then
    raise exception 'Selected option does not belong to the issued question';
  end if;

  new.answered_at := now();
  new.is_correct := (new.selected_option_id = expected_option_id);

  if new.is_correct and new.error_category is not null then
    raise exception 'An error category cannot be attached to a correct answer';
  end if;

  update public.issued_questions
  set consumed_at = now()
  where id = issued.id;

  return new;
end;
$$;
