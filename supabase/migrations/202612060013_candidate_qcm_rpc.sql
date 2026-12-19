-- Server-only RPC boundary for candidate QCM operations.
-- The web server must verify Supabase Auth first, then call these functions
-- with its service-role credential and the authenticated user ID.
-- Never grant these functions to anon or authenticated browser clients.

create or replace function public.start_candidate_practice_session(
  p_candidate_id uuid,
  p_track_id text
)
returns table (
  session_id uuid,
  track_id text,
  session_status public.practice_session_status,
  started_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  created_session public.practice_sessions%rowtype;
  track_is_active boolean;
begin
  if p_candidate_id is null then
    raise exception 'Authenticated candidate ID is required';
  end if;

  select et.is_active
    into track_is_active
  from public.exam_tracks et
  where et.id = p_track_id;

  if not found or track_is_active is distinct from true then
    raise exception 'Exam track is unavailable';
  end if;

  insert into public.practice_sessions(candidate_id, track_id)
  values (p_candidate_id, p_track_id)
  returning * into created_session;

  return query
  select created_session.id, created_session.track_id,
    created_session.status, created_session.started_at;
end;
$$;

create or replace function public.issue_candidate_practice_question(
  p_candidate_id uuid,
  p_session_id uuid,
  p_question_id uuid
)
returns table (
  delivery_token uuid,
  question_id uuid,
  question_version integer,
  track_id text,
  domain_id text,
  chapter_id text,
  learning_objective_id text,
  prompt text,
  options jsonb,
  difficulty smallint,
  estimated_seconds integer,
  issued_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  session_row public.practice_sessions%rowtype;
  question_row public.questions%rowtype;
  version_row public.question_versions%rowtype;
  delivery_row public.issued_questions%rowtype;
  option_payload jsonb;
begin
  select *
    into session_row
  from public.practice_sessions ps
  where ps.id = p_session_id
    and ps.candidate_id = p_candidate_id
  for update;

  if not found then
    raise exception 'Candidate practice session was not found';
  end if;
  if session_row.status <> 'active' then
    raise exception 'Candidate practice session is not active';
  end if;

  select *
    into question_row
  from public.questions q
  where q.id = p_question_id
  for share;

  if not found or question_row.status <> 'published' then
    raise exception 'Only published questions can be issued';
  end if;
  if question_row.track_id <> session_row.track_id then
    raise exception 'Question and practice session tracks do not match';
  end if;

  if exists (
    select 1
    from public.issued_questions iq
    where iq.session_id = p_session_id
      and iq.candidate_id = p_candidate_id
      and iq.question_id = p_question_id
  ) then
    raise exception 'Question has already been issued in this session';
  end if;

  select *
    into version_row
  from public.question_versions qv
  where qv.question_id = question_row.id
    and qv.version = question_row.current_version;

  if not found then
    raise exception 'Current published question version is missing';
  end if;

  insert into public.issued_questions(
    session_id, candidate_id, question_id, question_version
  ) values (
    p_session_id, p_candidate_id, question_row.id, question_row.current_version
  ) returning * into delivery_row;

  select jsonb_agg(
    jsonb_build_object('id', qo.id, 'text', qo.option_text)
    order by qo.position
  )
    into option_payload
  from public.question_options qo
  where qo.question_id = question_row.id
    and qo.version = question_row.current_version;

  return query
  select delivery_row.delivery_token,
    question_row.id,
    delivery_row.question_version,
    question_row.track_id,
    question_row.domain_id,
    question_row.chapter_id,
    question_row.learning_objective_id,
    version_row.prompt,
    option_payload,
    version_row.difficulty,
    version_row.estimated_seconds,
    delivery_row.issued_at;
end;
$$;

create or replace function public.submit_candidate_practice_answer(
  p_candidate_id uuid,
  p_session_id uuid,
  p_delivery_token uuid,
  p_selected_option_id uuid,
  p_idempotency_key uuid,
  p_error_category text default null
)
returns table (
  attempt_id uuid,
  question_id uuid,
  question_version integer,
  track_id text,
  chapter_id text,
  session_id uuid,
  selected_option_id uuid,
  is_correct boolean,
  answered_at timestamptz,
  error_category text,
  correct_option_id uuid,
  explanation text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  session_row public.practice_sessions%rowtype;
  delivery_row public.issued_questions%rowtype;
  attempt_row public.practice_attempts%rowtype;
  existing_delivery_token uuid;
  question_status public.question_status;
begin
  if p_candidate_id is null or p_session_id is null
    or p_delivery_token is null or p_selected_option_id is null
    or p_idempotency_key is null then
    raise exception 'Candidate, session, delivery, option and idempotency IDs are required';
  end if;

  if p_error_category is not null and p_error_category not in (
    'knowledge-gap', 'confusion', 'calculation', 'misreading', 'reasoning', 'rushed'
  ) then
    raise exception 'Unsupported learning error category';
  end if;

  -- Serialize retries with the same idempotency key before checking or writing.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_candidate_id::text || ':' || p_idempotency_key::text, 0)
  );

  select pa.*
    into attempt_row
  from public.practice_attempts pa
  where pa.candidate_id = p_candidate_id
    and pa.idempotency_key = p_idempotency_key
  for update;

  if found then
    select iq.delivery_token
      into existing_delivery_token
    from public.issued_questions iq
    where iq.id = attempt_row.issued_question_id;
    if existing_delivery_token <> p_delivery_token
      or attempt_row.session_id <> p_session_id
      or attempt_row.selected_option_id <> p_selected_option_id
      or attempt_row.error_category is distinct from p_error_category then
      raise exception 'Idempotency key was already used with a different answer';
    end if;

    return query
    select attempt_row.id, attempt_row.question_id, attempt_row.question_version,
      q.track_id, q.chapter_id, attempt_row.session_id,
      attempt_row.selected_option_id, attempt_row.is_correct,
      attempt_row.answered_at, attempt_row.error_category,
      qv.correct_option_id, qv.explanation
    from public.questions q
    join public.question_versions qv
      on qv.question_id = attempt_row.question_id
      and qv.version = attempt_row.question_version
    where q.id = attempt_row.question_id;
    return;
  end if;

  select *
    into session_row
  from public.practice_sessions ps
  where ps.id = p_session_id
    and ps.candidate_id = p_candidate_id
  for update;

  if not found then
    raise exception 'Candidate practice session was not found';
  end if;
  if session_row.status <> 'active' then
    raise exception 'Candidate practice session is not active';
  end if;

  select *
    into delivery_row
  from public.issued_questions iq
  where iq.delivery_token = p_delivery_token
    and iq.session_id = p_session_id
    and iq.candidate_id = p_candidate_id
  for update;

  if not found then
    raise exception 'Issued question does not belong to this candidate session';
  end if;
  if delivery_row.consumed_at is not null then
    raise exception 'Question delivery has already been consumed';
  end if;

  select q.status
    into question_status
  from public.questions q
  where q.id = delivery_row.question_id;

  if question_status is null or question_status in ('suspended', 'archived') then
    raise exception 'Suspended or archived question cannot be answered';
  end if;

  if not exists (
    select 1
    from public.question_options qo
    where qo.id = p_selected_option_id
      and qo.question_id = delivery_row.question_id
      and qo.version = delivery_row.question_version
  ) then
    raise exception 'Selected option does not belong to the issued question';
  end if;

  if p_error_category is not null and exists (
    select 1
    from public.question_versions qv
    where qv.question_id = delivery_row.question_id
      and qv.version = delivery_row.question_version
      and qv.correct_option_id = p_selected_option_id
  ) then
    raise exception 'An error category cannot be attached to a correct answer';
  end if;

  insert into public.practice_attempts(
    issued_question_id, session_id, candidate_id, question_id,
    question_version, selected_option_id, is_correct, idempotency_key, error_category
  ) values (
    delivery_row.id, delivery_row.session_id, delivery_row.candidate_id,
    delivery_row.question_id, delivery_row.question_version,
    p_selected_option_id, false, p_idempotency_key, p_error_category
  ) returning * into attempt_row;

  return query
  select attempt_row.id, attempt_row.question_id, attempt_row.question_version,
    q.track_id, q.chapter_id, attempt_row.session_id,
    attempt_row.selected_option_id, attempt_row.is_correct,
    attempt_row.answered_at, attempt_row.error_category,
    qv.correct_option_id, qv.explanation
  from public.questions q
  join public.question_versions qv
    on qv.question_id = attempt_row.question_id
    and qv.version = attempt_row.question_version
  where q.id = attempt_row.question_id;
end;
$$;

create or replace function public.create_candidate_question_report(
  p_candidate_id uuid,
  p_session_id uuid,
  p_delivery_token uuid,
  p_category text,
  p_description text,
  p_suggested_answer text default null
)
returns table (
  report_id uuid,
  question_id uuid,
  question_version integer,
  category public.question_report_category,
  description text,
  suggested_answer text,
  report_status public.question_report_status,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  session_row public.practice_sessions%rowtype;
  delivery_row public.issued_questions%rowtype;
  report_row public.question_reports%rowtype;
  mapped_category public.question_report_category;
  question_status public.question_status;
begin
  if p_candidate_id is null or p_session_id is null or p_delivery_token is null then
    raise exception 'Candidate, session and delivery IDs are required';
  end if;

  mapped_category := case p_category
    when 'incorrect-answer' then 'incorrect_answer'::public.question_report_category
    when 'ambiguous-wording' then 'ambiguous_wording'::public.question_report_category
    when 'multiple-valid-answers' then 'multiple_valid_answers'::public.question_report_category
    when 'outdated-reference' then 'outdated_reference'::public.question_report_category
    when 'incorrect-explanation' then 'incorrect_explanation'::public.question_report_category
    when 'calculation-error' then 'calculation_error'::public.question_report_category
    when 'other' then 'other'::public.question_report_category
    else null
  end;

  if mapped_category is null then
    raise exception 'Unsupported question report category';
  end if;
  if p_description is null or char_length(btrim(p_description)) not between 1 and 2000 then
    raise exception 'Report description must contain 1 to 2000 characters';
  end if;
  if p_suggested_answer is not null
    and char_length(btrim(p_suggested_answer)) not between 1 and 1000 then
    raise exception 'Suggested answer must contain 1 to 1000 characters';
  end if;

  select *
    into session_row
  from public.practice_sessions ps
  where ps.id = p_session_id
    and ps.candidate_id = p_candidate_id
  for share;

  if not found then
    raise exception 'Candidate practice session was not found';
  end if;

  select *
    into delivery_row
  from public.issued_questions iq
  where iq.delivery_token = p_delivery_token
    and iq.session_id = p_session_id
    and iq.candidate_id = p_candidate_id
  for update;

  if not found then
    raise exception 'Issued question does not belong to this candidate session';
  end if;

  select q.status
    into question_status
  from public.questions q
  where q.id = delivery_row.question_id;

  if question_status is null or question_status not in ('published', 'update_needed', 'suspended') then
    raise exception 'Issued question is not eligible for candidate reporting';
  end if;

  if exists (
    select 1
    from public.question_reports qr
    where qr.issued_question_id = delivery_row.id
      and qr.reporter_id = p_candidate_id
  ) then
    raise exception 'A report already exists for this question delivery';
  end if;

  insert into public.question_reports(
    issued_question_id, reporter_id, question_id, question_version,
    prompt_snapshot, category, description, suggested_answer, status
  ) values (
    delivery_row.id, p_candidate_id, delivery_row.question_id,
    delivery_row.question_version, 'SERVER-SNAPSHOT', mapped_category,
    btrim(p_description), nullif(btrim(p_suggested_answer), ''), 'open'
  ) returning * into report_row;

  insert into public.question_report_events(report_id, actor_id, event_type, event_payload)
  values (
    report_row.id, p_candidate_id, 'created',
    pg_catalog.jsonb_build_object('category', mapped_category)
  );

  return query
  select report_row.id, report_row.question_id, report_row.question_version,
    report_row.category, report_row.description, report_row.suggested_answer,
    report_row.status, report_row.created_at;
end;
$$;

-- These RPCs are called only by a trusted server after it has verified
-- Supabase Auth. Browser JWTs must not be able to invoke them directly.
revoke all on function public.start_candidate_practice_session(uuid, text) from public, anon, authenticated;
revoke all on function public.issue_candidate_practice_question(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.submit_candidate_practice_answer(uuid, uuid, uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.create_candidate_question_report(uuid, uuid, uuid, text, text, text) from public, anon, authenticated;

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant execute on function public.start_candidate_practice_session(uuid, text) to service_role;
grant execute on function public.issue_candidate_practice_question(uuid, uuid, uuid) to service_role;
grant execute on function public.submit_candidate_practice_answer(uuid, uuid, uuid, uuid, uuid, text) to service_role;
grant execute on function public.create_candidate_question_report(uuid, uuid, uuid, text, text, text) to service_role;
