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
  if (select count(*) from public.practice_sessions) <> 1 then
    raise exception 'Candidate can see another candidate session';
  end if;
  if (select count(*) from public.practice_attempts) <> 1 then
    raise exception 'Candidate can see another candidate attempt';
  end if;
  if (select count(*) from public.question_reports) <> 1 then
    raise exception 'Candidate can see another candidate report';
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
