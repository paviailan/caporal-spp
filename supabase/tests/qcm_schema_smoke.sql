-- PostgreSQL smoke and security tests for the QCM migrations.
-- Run as the database owner after applying all migrations in order.

grant select on public.profiles, public.practice_sessions,
  public.practice_attempts, public.question_reports to authenticated;

do $$
declare
  user_a uuid := '10000000-0000-4000-8000-000000000001';
  user_b uuid := '10000000-0000-4000-8000-000000000002';
  qid uuid;
  qspv uuid;
  spv_option_ids uuid[] := array[
    gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()
  ];
  session_id uuid;
  session_b uuid;
  delivery_id uuid;
  delivery_b uuid;
  attempt_id uuid := gen_random_uuid();
  report_id uuid;
  option_ids uuid[] := array[
    gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()
  ];
  correct_result boolean;
  report_snapshot text;
  question_status public.question_status;
  protected_table text;
begin
  insert into auth.users(id) values (user_a), (user_b);
  insert into public.profiles(id, display_name) values
    (user_a, 'Candidat A'),
    (user_b, 'Candidat B');

  insert into public.user_roles(user_id, role, assigned_by) values
    (user_a, 'editor', user_b),
    (user_b, 'admin', user_b);

  insert into public.pedagogical_domains(track_id, id, label, requires_expert_validation)
  values ('external-classic', 'MATH', 'Mathématiques', false);

  insert into public.pedagogical_chapters(track_id, domain_id, id, label)
  values ('external-classic', 'MATH', 'MATH-01', 'Arithmétique');

  insert into public.learning_objectives(track_id, domain_id, chapter_id, id, label)
  values ('external-classic', 'MATH', 'MATH-01', 'MATH-01-OBJ-01', 'Calcul');

  insert into public.questions(
    stable_key, track_id, domain_id, chapter_id, learning_objective_id
  ) values (
    'TEST-CLASSIC-001', 'external-classic', 'MATH', 'MATH-01', 'MATH-01-OBJ-01'
  ) returning id into qid;

  insert into public.question_versions(
    question_id, version, prompt, explanation, difficulty,
    estimated_seconds, correct_option_id
  ) values (
    qid, 1, 'Combien font 2 + 2 ?', 'La somme vaut quatre.', 1, 30, option_ids[1]
  );

  insert into public.question_options(id, question_id, version, option_text, position)
  values
    (option_ids[1], qid, 1, '4', 1),
    (option_ids[2], qid, 1, '3', 2),
    (option_ids[3], qid, 1, '5', 3),
    (option_ids[4], qid, 1, '6', 4);

  insert into public.question_sources(
    question_id, version, source_type, title, issuer, reference, verified_at
  ) values (
    qid, 1, 'original_content', 'Contenu original', 'Caporal SPP',
    'TEST-001', current_date
  );

  insert into public.editorial_reviews(
    question_id, version, stage, decision, reviewer_id
  ) values
    (qid, 1, 'source', 'approved', user_a),
    (qid, 1, 'pedagogical', 'approved', user_a);

  update public.questions set status = 'published' where id = qid;

  -- A new version must automatically become current and unpublish the question.
  insert into public.question_versions(
    question_id, version, prompt, explanation, difficulty,
    estimated_seconds, correct_option_id
  ) values (
    qid, 2, 'Combien font 3 + 2 ?', 'La somme vaut cinq.', 1, 30, option_ids[1]
  );

  select status into question_status from public.questions where id = qid;
  if question_status <> 'update_needed' then
    raise exception 'New version did not move the question to update_needed';
  end if;

  insert into public.question_options(id, question_id, version, option_text, position)
  values
    (option_ids[1], qid, 2, '5', 1),
    (option_ids[2], qid, 2, '4', 2),
    (option_ids[3], qid, 2, '6', 3),
    (option_ids[4], qid, 2, '7', 4);

  insert into public.question_sources(
    question_id, version, source_type, title, issuer, reference, verified_at
  ) values (
    qid, 2, 'original_content', 'Contenu original v2', 'Caporal SPP',
    'TEST-002', current_date
  );

  insert into public.editorial_reviews(
    question_id, version, stage, decision, reviewer_id
  ) values
    (qid, 2, 'source', 'approved', user_a),
    (qid, 2, 'pedagogical', 'approved', user_a);

  update public.questions set status = 'published' where id = qid;

  insert into public.practice_sessions(candidate_id, track_id)
  values (user_a, 'external-classic')
  returning id into session_id;

  -- track_id, delivery token and issue timestamp are server-populated.
  insert into public.issued_questions(
    session_id, candidate_id, question_id, question_version
  ) values (
    session_id, user_a, qid, 2
  ) returning id into delivery_id;

  -- Deliberately submit a false client-side correctness value.
  insert into public.practice_attempts(
    id, issued_question_id, session_id, candidate_id, question_id,
    question_version, selected_option_id, is_correct, idempotency_key, answered_at
  ) values (
    attempt_id, delivery_id, session_id, user_a, qid,
    2, option_ids[1], false, gen_random_uuid(), timestamptz '2000-01-01 00:00:00+00'
  ) returning is_correct into correct_result;

  if correct_result is distinct from true then
    raise exception 'Database did not calculate correctness from the answer key';
  end if;

  if (select answered_at < timestamptz '2020-01-01 00:00:00+00'
      from public.practice_attempts where id = attempt_id) then
    raise exception 'Database accepted a forged historical answer timestamp';
  end if;

  begin
    update public.question_versions
    set prompt = 'Tentative de réécriture historique'
    where question_id = qid and version = 1;
    raise exception 'An immutable question version was unexpectedly modified';
  exception
    when others then
      if sqlerrm = 'An immutable question version was unexpectedly modified' then
        raise;
      end if;
  end;

  -- The same issuance cannot be consumed twice, even with a new idempotency key.
  begin
    insert into public.practice_attempts(
      issued_question_id, session_id, candidate_id, question_id,
      question_version, selected_option_id, is_correct, idempotency_key
    ) values (
      delivery_id, session_id, user_a, qid,
      2, option_ids[2], true, gen_random_uuid()
    );
    raise exception 'A second attempt on the same issuance was unexpectedly accepted';
  exception
    when others then
      if sqlerrm = 'A second attempt on the same issuance was unexpectedly accepted' then
        raise;
      end if;
  end;

  insert into public.question_reports(
    issued_question_id, reporter_id, question_id, question_version,
    prompt_snapshot, category, description, suggested_answer, status
  ) values (
    delivery_id, user_a, qid, 2, 'CLIENT-SUPPLIED SNAPSHOT',
    'incorrect_answer', 'Vérifier cette question', 'Réponse suggérée', 'resolved'
  ) returning id into report_id;

  select prompt_snapshot into report_snapshot
  from public.question_reports where id = report_id;

  if report_snapshot <> 'Combien font 3 + 2 ?' then
    raise exception 'Report prompt snapshot was not derived from the issued version';
  end if;

  if (select status from public.question_reports where id = report_id) <> 'open' then
    raise exception 'New candidate report was not forced to open state';
  end if;

  -- Create equivalent records for candidate B so every ownership policy is
  -- tested against real rows belonging to another account.
  insert into public.practice_sessions(candidate_id, track_id)
  values (user_b, 'external-classic')
  returning id into session_b;

  insert into public.issued_questions(
    session_id, candidate_id, question_id, question_version
  ) values (session_b, user_b, qid, 2)
  returning id into delivery_b;

  insert into public.practice_attempts(
    issued_question_id, session_id, candidate_id, question_id,
    question_version, selected_option_id, is_correct, idempotency_key
  ) values (
    delivery_b, session_b, user_b, qid, 2, option_ids[2], true, gen_random_uuid()
  );

  insert into public.question_reports(
    issued_question_id, reporter_id, question_id, question_version,
    prompt_snapshot, category, description
  ) values (
    delivery_b, user_b, qid, 2, 'ignored', 'other', 'Signalement candidat B'
  );

  -- A candidate cannot publish a question without expert validation on an
  -- expert-required domain.
  insert into public.pedagogical_domains(track_id, id, label, requires_expert_validation)
  values ('external-spv', 'INC', 'Incendie', true);
  insert into public.pedagogical_chapters(track_id, domain_id, id, label)
  values ('external-spv', 'INC', 'INC-01', 'Fondamentaux incendie');
  insert into public.learning_objectives(track_id, domain_id, chapter_id, id, label)
  values ('external-spv', 'INC', 'INC-01', 'INC-01-OBJ-01', 'Connaissances');

  insert into public.questions(
    stable_key, track_id, domain_id, chapter_id, learning_objective_id
  ) values (
    'TEST-SPV-001', 'external-spv', 'INC', 'INC-01', 'INC-01-OBJ-01'
  ) returning id into qspv;

  insert into public.question_versions(
    question_id, version, prompt, explanation, difficulty,
    estimated_seconds, correct_option_id
  ) values (
    qspv, 1, 'Question SPV de contrôle', 'Explication de contrôle.', 1, 30, spv_option_ids[1]
  );

  insert into public.question_options(id, question_id, version, option_text, position)
  values
    (spv_option_ids[1], qspv, 1, 'Choix A', 1),
    (spv_option_ids[2], qspv, 1, 'Choix B', 2),
    (spv_option_ids[3], qspv, 1, 'Choix C', 3),
    (spv_option_ids[4], qspv, 1, 'Choix D', 4);

  insert into public.question_sources(
    question_id, version, source_type, title, issuer, reference, verified_at
  ) values (
    qspv, 1, 'institutional', 'Référence institutionnelle', 'Organisme',
    'TEST-SPV-001', current_date
  );

  insert into public.editorial_reviews(
    question_id, version, stage, decision, reviewer_id
  ) values
    (qspv, 1, 'source', 'approved', user_a),
    (qspv, 1, 'pedagogical', 'approved', user_a);

  begin
    update public.questions set status = 'published' where id = qspv;
    raise exception 'SPV question unexpectedly published without expert validation';
  exception
    when others then
      if sqlerrm = 'SPV question unexpectedly published without expert validation' then
        raise;
      end if;
  end;

  insert into public.editorial_reviews(
    question_id, version, stage, decision, reviewer_id
  ) values (qspv, 1, 'expert', 'approved', user_a);

  update public.questions set status = 'published' where id = qspv;
end;
$$;

-- Exercise the server-only RPC boundary using the isolated service role.
set role service_role;

do $rpc$
declare
  user_a uuid := '10000000-0000-4000-8000-000000000001';
  user_b uuid := '10000000-0000-4000-8000-000000000002';
  classic_question_id uuid;
  spv_question_id uuid;
  rpc_session_id uuid;
  auto_session_id uuid;
  rpc_delivery_token uuid;
  rpc_option_id uuid;
  rpc_idempotency_key uuid := gen_random_uuid();
  rpc_attempt_id uuid;
  replay_attempt_id uuid;
  rpc_report_id uuid;
  rpc_prompt text;
  rpc_options jsonb;
  corrected_option_ids uuid[] := array[
    gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()
  ];
  corrected_payload jsonb;
  review_result record;
  correction_result record;
  admin_report_id uuid;
  answer_result record;
  replay_result record;
  issue_result record;
  auto_issue_result record;
  report_result record;
  available_question_count integer;
begin
  if has_function_privilege('authenticated',
    'public.start_candidate_practice_session(uuid,text)', 'EXECUTE') then
    raise exception 'Browser authenticated role can execute server-only QCM RPC';
  end if;

  if has_function_privilege('authenticated',
    'public.issue_next_candidate_practice_question(uuid,uuid,text,text,smallint)', 'EXECUTE') then
    raise exception 'Browser authenticated role can execute next-question selection RPC';
  end if;

  select id into classic_question_id
  from public.questions where stable_key = 'TEST-CLASSIC-001';

  select id into spv_question_id
  from public.questions where stable_key = 'TEST-SPV-001';

  -- The server selects only published questions matching the session track
  -- and optional pedagogical filters. No candidate-supplied question ID is needed.
  select started.session_id into auto_session_id
  from public.start_candidate_practice_session(user_a, 'external-spv') started;

  select count(*) into available_question_count
  from public.issue_next_candidate_practice_question(
    user_a, auto_session_id, 'SAP', 'SAP-01', 1::smallint
  );
  if available_question_count <> 0 then
    raise exception 'Next-question selector ignored the requested domain/chapter filters';
  end if;

  select * into auto_issue_result
  from public.issue_next_candidate_practice_question(
    user_a, auto_session_id, 'INC', 'INC-01', 1::smallint
  );

  if auto_issue_result.question_id is distinct from spv_question_id
    or auto_issue_result.track_id <> 'external-spv'
    or auto_issue_result.domain_id <> 'INC'
    or auto_issue_result.chapter_id <> 'INC-01'
    or auto_issue_result.difficulty <> 1
    or auto_issue_result.prompt <> 'Question SPV de contrôle'
    or jsonb_array_length(auto_issue_result.options) <> 4 then
    raise exception 'Next-question selector returned a question outside its filters or an unsafe projection';
  end if;

  select count(*) into available_question_count
  from public.issue_next_candidate_practice_question(user_a, auto_session_id, null, null, null);
  if available_question_count <> 0 then
    raise exception 'Next-question selector repeated a question within the same session';
  end if;

  select qo.id into rpc_option_id
  from public.question_options qo
  where qo.question_id = classic_question_id and qo.version = 2
  order by qo.position limit 1;

  select started.session_id into rpc_session_id
  from public.start_candidate_practice_session(user_a, 'external-classic') started;

  select * into issue_result
  from public.issue_candidate_practice_question(user_a, rpc_session_id, classic_question_id);

  rpc_delivery_token := issue_result.delivery_token;
  rpc_prompt := issue_result.prompt;
  rpc_options := issue_result.options;

  if rpc_prompt <> 'Combien font 3 + 2 ?' then
    raise exception 'RPC did not return the issued question prompt';
  end if;
  if jsonb_array_length(rpc_options) <> 4
    or rpc_options::text like '%correct_option_id%'
    or rpc_options::text like '%explanation%' then
    raise exception 'RPC question projection exposed private answer data or invalid options';
  end if;

  -- Same question cannot be issued twice in one active session.
  begin
    perform *
    from public.issue_candidate_practice_question(user_a, rpc_session_id, classic_question_id);
    raise exception 'RPC unexpectedly issued the same question twice in one session';
  exception
    when others then
      if sqlerrm = 'RPC unexpectedly issued the same question twice in one session' then
        raise;
      end if;
  end;

  -- A classic session cannot receive an SPV question.
  begin
    perform *
    from public.issue_candidate_practice_question(user_a, rpc_session_id, spv_question_id);
    raise exception 'RPC unexpectedly mixed the classic and SPV tracks';
  exception
    when others then
      if sqlerrm = 'RPC unexpectedly mixed the classic and SPV tracks' then
        raise;
      end if;
  end;

  select * into answer_result
  from public.submit_candidate_practice_answer(
    user_a, rpc_session_id, rpc_delivery_token, rpc_option_id,
    rpc_idempotency_key, null
  );

  if answer_result.is_correct is distinct from true
    or answer_result.correct_option_id is distinct from rpc_option_id
    or answer_result.explanation <> 'La somme vaut cinq.' then
    raise exception 'RPC did not return the server-calculated answer correction';
  end if;
  rpc_attempt_id := answer_result.attempt_id;

  -- A retry with the same key and payload returns the original attempt.
  select * into replay_result
  from public.submit_candidate_practice_answer(
    user_a, rpc_session_id, rpc_delivery_token, rpc_option_id,
    rpc_idempotency_key, null
  );
  replay_attempt_id := replay_result.attempt_id;

  if replay_attempt_id <> rpc_attempt_id then
    raise exception 'Idempotent RPC retry created a second attempt';
  end if;

  -- Reusing the key with a different payload is rejected.
  begin
    perform *
    from public.submit_candidate_practice_answer(
      user_a, rpc_session_id, rpc_delivery_token,
      (select qo.id from public.question_options qo
       where qo.question_id = classic_question_id and qo.version = 2
       order by qo.position desc limit 1),
      rpc_idempotency_key, null
    );
    raise exception 'RPC accepted an idempotency key with a different payload';
  exception
    when others then
      if sqlerrm = 'RPC accepted an idempotency key with a different payload' then
        raise;
      end if;
  end;

  -- A different key cannot consume the same issuance a second time.
  begin
    perform *
    from public.submit_candidate_practice_answer(
      user_a, rpc_session_id, rpc_delivery_token, rpc_option_id,
      gen_random_uuid(), null
    );
    raise exception 'RPC accepted a second answer for one issuance';
  exception
    when others then
      if sqlerrm = 'RPC accepted a second answer for one issuance' then
        raise;
      end if;
  end;

  select * into report_result
  from public.create_candidate_question_report(
    user_a, rpc_session_id, rpc_delivery_token,
    'incorrect-answer', 'Merci de vérifier cette question.', 'Une autre réponse'
  );

  rpc_report_id := report_result.report_id;

  if report_result.report_status <> 'open'
    or report_result.question_version <> 2 then
    raise exception 'RPC did not create an open report on the exact issued version';
  end if;

  if (select prompt_snapshot from public.question_reports where id = rpc_report_id)
    <> 'Combien font 3 + 2 ?' then
    raise exception 'RPC report did not preserve the server-side issued prompt snapshot';
  end if;

  if not exists (
    select 1 from public.question_report_events
    where report_id = rpc_report_id and actor_id = user_a and event_type = 'created'
  ) then
    raise exception 'RPC report creation did not append an audit event';
  end if;

  -- Editors may review and correct a report; the correction creates version 3.
  select * into review_result
  from public.move_candidate_question_report_into_review(user_a, rpc_report_id);

  if review_result.report_status <> 'in_review' then
    raise exception 'Editor could not move an open report into review';
  end if;

  corrected_payload := pg_catalog.jsonb_build_object(
    'prompt', 'Combien font 4 + 2 ?',
    'explanation', 'La somme de quatre et deux vaut six.',
    'difficulty', 2,
    'estimatedSeconds', 45,
    'correctOptionId', corrected_option_ids[1],
    'options', pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('id', corrected_option_ids[1], 'text', '6'),
      pg_catalog.jsonb_build_object('id', corrected_option_ids[2], 'text', '5'),
      pg_catalog.jsonb_build_object('id', corrected_option_ids[3], 'text', '7'),
      pg_catalog.jsonb_build_object('id', corrected_option_ids[4], 'text', '8')
    ),
    'sources', pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'type', 'original_content',
        'title', 'Correction originale',
        'issuer', 'Équipe éditoriale',
        'reference', 'TEST-CORRECTION-003',
        'verifiedAt', current_date::text,
        'licenseNote', 'Contenu de test original'
      )
    )
  );

  select * into correction_result
  from public.resolve_candidate_question_report(
    user_a, rpc_report_id, 'corrected',
    'Correction validée par l’éditeur.', corrected_payload
  );

  if correction_result.report_decision <> 'corrected'
    or correction_result.report_status <> 'resolved'
    or correction_result.question_version <> 3
    or correction_result.question_status <> 'update_needed' then
    raise exception 'Editorial correction did not append a new unpublished question version';
  end if;

  if (select count(*) from public.question_options
      where question_id = classic_question_id and version = 3) <> 4
    or (select count(*) from public.question_sources
      where question_id = classic_question_id and version = 3) <> 1
    or (select count(*) from public.editorial_reviews
      where question_id = classic_question_id and version = 3) <> 0 then
    raise exception 'Corrected version content or fresh-review requirements are invalid';
  end if;

  select qr.id into admin_report_id
  from public.question_reports qr
  where qr.reporter_id = user_b and qr.question_id = classic_question_id
  order by qr.created_at desc limit 1;

  -- A report on version 2 cannot correct the already-current version 3.
  begin
    perform *
    from public.resolve_candidate_question_report(
      user_a, admin_report_id, 'corrected',
      'Tentative de correction obsolète.', corrected_payload
    );
    raise exception 'RPC accepted a stale report correction';
  exception
    when others then
      if sqlerrm = 'RPC accepted a stale report correction' then
        raise;
      end if;
  end;

  -- An editor cannot suspend; only the administrator can.
  begin
    perform *
    from public.resolve_candidate_question_report(
      user_a, admin_report_id, 'suspended',
      'Suspension interdite à un éditeur.', null
    );
    raise exception 'RPC allowed an editor to suspend a question';
  exception
    when others then
      if sqlerrm = 'RPC allowed an editor to suspend a question' then
        raise;
      end if;
  end;

  select * into correction_result
  from public.resolve_candidate_question_report(
    user_b, admin_report_id, 'suspended',
    'Suspension décidée par un administrateur.', null
  );

  if correction_result.question_status <> 'suspended'
    or correction_result.report_decision <> 'suspended' then
    raise exception 'Administrator could not suspend a reported question';
  end if;

  -- A delivery can only receive one candidate report.
  begin
    perform *
    from public.create_candidate_question_report(
      user_a, rpc_session_id, rpc_delivery_token,
      'other', 'Deuxième signalement', null
    );
    raise exception 'RPC unexpectedly accepted a duplicate report for one delivery';
  exception
    when others then
      if sqlerrm = 'RPC unexpectedly accepted a duplicate report for one delivery' then
        raise;
      end if;
  end;
end;
$rpc$;

reset role;

-- Exercise RLS as candidate A: only A's records must be visible.
set role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', false);

do $$
declare
  protected_table text;
begin
  if (select count(*) from public.profiles) <> 1 then
    raise exception 'Candidate can see another candidate profile';
  end if;
  if (select count(*) from public.practice_sessions) <> 3 then
    raise exception 'Candidate can see another candidate session or the expected own-session count changed';
  end if;
  if (select count(*) from public.practice_attempts) <> 2 then
    raise exception 'Candidate can see another candidate attempt or the expected own-attempt count changed';
  end if;
  if (select count(*) from public.question_reports) <> 2 then
    raise exception 'Candidate can see another candidate report or the expected own-report count changed';
  end if;

  -- Candidate JWTs must not be able to query privileged/editorial tables.
  foreach protected_table in array array[
      'public.user_roles',
      'public.pedagogical_domains',
      'public.pedagogical_chapters',
      'public.learning_objectives',
      'public.questions',
      'public.question_versions',
      'public.question_options',
      'public.question_sources',
      'public.editorial_reviews',
      'public.issued_questions',
      'public.question_report_events'
    ] loop
      begin
        execute format('select * from %s limit 1', protected_table);
        raise exception 'Candidate unexpectedly accessed protected table %', protected_table;
      exception
        when insufficient_privilege then null;
      end;
  end loop;

  begin
    execute 'update public.profiles set created_at = now()';
    raise exception 'Candidate unexpectedly updated a protected profile column';
  exception
    when insufficient_privilege then null;
  end;

  begin
    execute 'insert into public.question_reports(issued_question_id, reporter_id, question_id, question_version, prompt_snapshot, category, description) values (gen_random_uuid(), auth.uid(), gen_random_uuid(), 1, ''x'', ''other'', ''x'')';
    raise exception 'Candidate unexpectedly inserted a report without the server route';
  exception
    when insufficient_privilege then null;
  end;
end;
$$;

reset role;
