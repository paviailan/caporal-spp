-- Caporal SPP — transactional QCM guards
-- Draft only. Apply and test on a disposable PostgreSQL instance first.

alter table public.practice_sessions
  add constraint practice_sessions_id_candidate_track_unique
  unique (id, candidate_id, track_id);

alter table public.issued_questions
  add column track_id text;

update public.issued_questions iq
set track_id = q.track_id
from public.questions q
where q.id = iq.question_id;

alter table public.issued_questions
  alter column track_id set not null;

alter table public.issued_questions
  add constraint issued_questions_session_track_fk
    foreign key (session_id, candidate_id, track_id)
    references public.practice_sessions(id, candidate_id, track_id)
    on delete cascade,
  add constraint issued_questions_question_track_fk
    foreign key (question_id, track_id)
    references public.questions(id, track_id)
    on delete restrict,
  add constraint issued_questions_report_reference_unique
    unique (id, candidate_id, question_id, question_version),
  add constraint issued_questions_attempt_reference_unique
    unique (id, session_id, candidate_id, question_id, question_version);

do $block$
declare
  foreign_key_name text;
begin
  select c.conname
    into foreign_key_name
  from pg_constraint c
  where c.conrelid = 'public.practice_attempts'::regclass
    and c.contype = 'f'
    and pg_get_constraintdef(c.oid)
      like 'FOREIGN KEY (issued_question_id, session_id, candidate_id)%';

  if foreign_key_name is null then
    raise exception 'Could not locate the original practice attempt issuance foreign key';
  end if;

  execute format(
    'alter table public.practice_attempts drop constraint %I',
    foreign_key_name
  );
end;
$block$;

alter table public.practice_attempts
  add constraint practice_attempts_exact_issuance_fk
  foreign key (
    issued_question_id, session_id, candidate_id, question_id, question_version
  )
  references public.issued_questions(
    id, session_id, candidate_id, question_id, question_version
  )
  on delete restrict;

do $block$
declare
  foreign_key_name text;
begin
  select c.conname
    into foreign_key_name
  from pg_constraint c
  where c.conrelid = 'public.question_reports'::regclass
    and c.contype = 'f'
    and pg_get_constraintdef(c.oid)
      like 'FOREIGN KEY (issued_question_id, reporter_id)%';

  if foreign_key_name is null then
    raise exception 'Could not locate the original question report issuance foreign key';
  end if;

  execute format(
    'alter table public.question_reports drop constraint %I',
    foreign_key_name
  );
end;
$block$;

alter table public.question_reports
  add constraint question_reports_exact_issuance_fk
  foreign key (
    issued_question_id, reporter_id, question_id, question_version
  )
  references public.issued_questions(
    id, candidate_id, question_id, question_version
  )
  on delete restrict;

create or replace function public.grade_practice_attempt_from_answer_key()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  issued public.issued_questions%rowtype;
  expected_option_id uuid;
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

  -- Never trust a client-supplied correctness value.
  new.is_correct := (new.selected_option_id = expected_option_id);

  update public.issued_questions
  set consumed_at = now()
  where id = issued.id;

  return new;
end;
$$;

create trigger practice_attempts_server_grading
before insert on public.practice_attempts
for each row execute function public.grade_practice_attempt_from_answer_key();

create or replace function public.snapshot_question_report_prompt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  expected_prompt text;
begin
  select qv.prompt
    into expected_prompt
  from public.question_versions qv
  where qv.question_id = new.question_id
    and qv.version = new.question_version;

  if not found then
    raise exception 'Reported question version does not exist';
  end if;

  -- The snapshot is taken from the version actually issued, never the browser.
  new.prompt_snapshot := expected_prompt;
  return new;
end;
$$;

create trigger question_reports_server_snapshot
before insert on public.question_reports
for each row execute function public.snapshot_question_report_prompt();

-- A report can only be created once for a given candidate and delivery.
create unique index question_reports_one_per_delivery
  on public.question_reports(issued_question_id, reporter_id);
