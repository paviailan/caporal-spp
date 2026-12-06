-- Server-only editorial report workflow.
-- The web server authenticates the user and supplies the trusted actor ID;
-- these RPCs re-check the stored editorial role before any mutation.

create or replace function public.move_candidate_question_report_into_review(
  p_actor_id uuid,
  p_report_id uuid
)
returns table (
  report_id uuid,
  report_status public.question_report_status,
  reviewed_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  report_row public.question_reports%rowtype;
  event_time timestamptz := now();
begin
  if p_actor_id is null or not exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_actor_id and ur.role in ('editor', 'admin')
  ) then
    raise exception 'An editor or administrator role is required';
  end if;

  select *
    into report_row
  from public.question_reports qr
  where qr.id = p_report_id
  for update;

  if not found then
    raise exception 'Question report was not found';
  end if;
  if report_row.status <> 'open' then
    raise exception 'Only an open report can be moved into review';
  end if;

  update public.question_reports
  set status = 'in_review',
      reviewed_at = event_time
  where id = report_row.id
  returning * into report_row;

  insert into public.question_report_events(report_id, actor_id, event_type, event_payload, created_at)
  values (
    report_row.id, p_actor_id, 'review_started',
    pg_catalog.jsonb_build_object('previous_status', 'open'),
    event_time
  );

  return query
  select report_row.id, report_row.status, report_row.reviewed_at;
end;
$$;

create or replace function public.resolve_candidate_question_report(
  p_actor_id uuid,
  p_report_id uuid,
  p_decision text,
  p_admin_comment text,
  p_corrected_version jsonb default null
)
returns table (
  report_id uuid,
  report_decision public.question_report_decision,
  report_status public.question_report_status,
  question_id uuid,
  question_version integer,
  question_status public.question_status,
  resolved_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  report_row public.question_reports%rowtype;
  question_row public.questions%rowtype;
  mapped_decision public.question_report_decision;
  actor_is_admin boolean;
  event_time timestamptz := now();
  next_version integer;
  prompt_text text;
  explanation_text text;
  difficulty_value integer;
  estimated_seconds_value integer;
  correct_option_id uuid;
  option_item jsonb;
  source_item jsonb;
  option_id uuid;
  option_text text;
  option_position smallint := 0;
  source_type_value public.question_source_type;
  source_title text;
  source_issuer text;
  source_reference text;
  source_url text;
  source_published_at date;
  source_verified_at date;
  source_license_note text;
  option_ids uuid[] := array[]::uuid[];
  option_texts text[] := array[]::text[];
  corrected_version_number integer;
begin
  if p_actor_id is null then
    raise exception 'An authenticated editorial actor is required';
  end if;

  select exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_actor_id and ur.role = 'admin'
  ) into actor_is_admin;

  if not actor_is_admin and not exists (
    select 1 from public.user_roles ur
    where ur.user_id = p_actor_id and ur.role = 'editor'
  ) then
    raise exception 'An editor or administrator role is required';
  end if;

  mapped_decision := case p_decision
    when 'confirmed-no-change' then 'confirmed_no_change'::public.question_report_decision
    when 'corrected' then 'corrected'::public.question_report_decision
    when 'suspended' then 'suspended'::public.question_report_decision
    when 'rejected' then 'rejected'::public.question_report_decision
    when 'duplicate' then 'duplicate'::public.question_report_decision
    else null
  end;

  if mapped_decision is null then
    raise exception 'Unsupported question report decision';
  end if;
  if mapped_decision = 'suspended' and not actor_is_admin then
    raise exception 'Only an administrator may suspend a question';
  end if;
  if p_admin_comment is null or char_length(btrim(p_admin_comment)) not between 1 and 2000 then
    raise exception 'Editorial resolution comment must contain 1 to 2000 characters';
  end if;
  if mapped_decision = 'corrected' and p_corrected_version is null then
    raise exception 'A complete corrected question version is required';
  end if;
  if mapped_decision <> 'corrected' and p_corrected_version is not null then
    raise exception 'Corrected version data is allowed only for a corrected decision';
  end if;

  select *
    into report_row
  from public.question_reports qr
  where qr.id = p_report_id
  for update;

  if not found then
    raise exception 'Question report was not found';
  end if;
  if report_row.status not in ('open', 'in_review') then
    raise exception 'Question report has already been resolved';
  end if;

  select *
    into question_row
  from public.questions q
  where q.id = report_row.question_id
  for update;

  if not found then
    raise exception 'Reported question was not found';
  end if;

  if mapped_decision = 'corrected' then
    if report_row.question_version <> question_row.current_version then
      raise exception 'Reported question version is no longer current';
    end if;
    if question_row.status in ('suspended', 'archived') then
      raise exception 'Suspended or archived questions cannot be corrected through a candidate report';
    end if;
    if pg_catalog.jsonb_typeof(p_corrected_version) <> 'object' then
      raise exception 'Corrected version must be a JSON object';
    end if;
    if pg_catalog.jsonb_typeof(p_corrected_version->'options') <> 'array' then
      raise exception 'Corrected version options must be a JSON array';
    end if;
    if pg_catalog.jsonb_array_length(p_corrected_version->'options') <> 4 then
      raise exception 'Corrected version must contain exactly four options';
    end if;
    if pg_catalog.jsonb_typeof(p_corrected_version->'sources') <> 'array' then
      raise exception 'Corrected version sources must be a JSON array';
    end if;
    if pg_catalog.jsonb_array_length(p_corrected_version->'sources') < 1 then
      raise exception 'Corrected version must contain at least one source';
    end if;

    prompt_text := btrim(p_corrected_version->>'prompt');
    explanation_text := btrim(p_corrected_version->>'explanation');
    difficulty_value := (p_corrected_version->>'difficulty')::integer;
    estimated_seconds_value := (p_corrected_version->>'estimatedSeconds')::integer;
    correct_option_id := (p_corrected_version->>'correctOptionId')::uuid;

    if prompt_text is null or prompt_text = ''
      or explanation_text is null or explanation_text = ''
      or difficulty_value is null or difficulty_value not between 1 and 4
      or estimated_seconds_value is null or estimated_seconds_value not between 10 and 3600
      or correct_option_id is null then
      raise exception 'Corrected version prompt, explanation, difficulty or estimated time is invalid';
    end if;

    for option_item in
      select value from pg_catalog.jsonb_array_elements(p_corrected_version->'options')
    loop
      option_position := option_position + 1;
      option_id := (option_item->>'id')::uuid;
      option_text := btrim(option_item->>'text');

      if option_id is null or option_text is null or option_text = ''
        or option_id = any(option_ids)
        or pg_catalog.lower(option_text) = any(option_texts) then
        raise exception 'Corrected version options must have unique UUIDs and distinct non-empty texts';
      end if;

      option_ids := pg_catalog.array_append(option_ids, option_id);
      option_texts := pg_catalog.array_append(option_texts, pg_catalog.lower(option_text));
    end loop;

    if not correct_option_id = any(option_ids) then
      raise exception 'Corrected version correctOptionId must reference one of its four options';
    end if;

    next_version := question_row.current_version + 1;

    insert into public.question_versions(
      question_id, version, prompt, explanation, difficulty,
      estimated_seconds, correct_option_id, created_by
    ) values (
      question_row.id, next_version, prompt_text, explanation_text,
      difficulty_value, estimated_seconds_value, correct_option_id, p_actor_id
    );

    option_position := 0;
    for option_item in
      select value from pg_catalog.jsonb_array_elements(p_corrected_version->'options')
    loop
      option_position := option_position + 1;
      insert into public.question_options(id, question_id, version, option_text, position)
      values (
        (option_item->>'id')::uuid,
        question_row.id,
        next_version,
        btrim(option_item->>'text'),
        option_position
      );
    end loop;

    for source_item in
      select value from pg_catalog.jsonb_array_elements(p_corrected_version->'sources')
    loop
      source_type_value := (source_item->>'type')::public.question_source_type;
      source_title := btrim(source_item->>'title');
      source_issuer := btrim(source_item->>'issuer');
      source_reference := btrim(source_item->>'reference');
      source_url := nullif(btrim(source_item->>'url'), '');
      source_published_at := nullif(source_item->>'publishedAt', '')::date;
      source_verified_at := (source_item->>'verifiedAt')::date;
      source_license_note := nullif(btrim(source_item->>'licenseNote'), '');

      if source_title is null or source_title = ''
        or source_issuer is null or source_issuer = ''
        or source_reference is null or source_reference = ''
        or source_verified_at is null then
        raise exception 'Corrected version source is missing required metadata';
      end if;

      insert into public.question_sources(
        question_id, version, source_type, title, issuer, reference,
        url, published_at, verified_at, license_note
      ) values (
        question_row.id, next_version, source_type_value, source_title,
        source_issuer, source_reference, source_url, source_published_at,
        source_verified_at, source_license_note
      );
    end loop;

    select * into question_row
    from public.questions q
    where q.id = report_row.question_id;
  end if;

  if mapped_decision = 'suspended' then
    update public.questions
    set status = 'suspended', updated_at = event_time
    where id = question_row.id
    returning * into question_row;
  end if;

  update public.question_reports
  set status = 'resolved',
      decision = mapped_decision,
      admin_comment = btrim(p_admin_comment),
      resolved_by = p_actor_id,
      reviewed_at = coalesce(reviewed_at, event_time),
      resolved_at = event_time
  where id = report_row.id
  returning * into report_row;

  insert into public.question_report_events(report_id, actor_id, event_type, event_payload, created_at)
  values (
    report_row.id, p_actor_id, 'resolved',
    pg_catalog.jsonb_build_object(
      'decision', mapped_decision,
      'question_version', question_row.current_version
    ),
    event_time
  );

  return query
  select report_row.id, report_row.decision, report_row.status,
    question_row.id, question_row.current_version, question_row.status,
    report_row.resolved_at;
end;
$$;

revoke all on function public.move_candidate_question_report_into_review(uuid, uuid) from public, anon, authenticated;
revoke all on function public.resolve_candidate_question_report(uuid, uuid, text, text, jsonb) from public, anon, authenticated;

grant execute on function public.move_candidate_question_report_into_review(uuid, uuid) to service_role;
grant execute on function public.resolve_candidate_question_report(uuid, uuid, text, text, jsonb) to service_role;
