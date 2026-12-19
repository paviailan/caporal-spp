-- Caporal SPP — QCM integrity constraints
-- Follow-up to 202612060001_qcm_core.sql.
-- Draft only: validate against a disposable local PostgreSQL/Supabase instance
-- before any remote application.

-- Ensure a question's active version exists. Deferred to support creating the
-- question and its first version in one transaction.
alter table public.questions
  add constraint questions_current_version_fk
  foreign key (id, current_version)
  references public.question_versions(question_id, version)
  deferrable initially deferred;

create or replace function public.assert_qcm_version_integrity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  target_question_id uuid;
  target_version integer;
  option_count integer;
  correct_option_id uuid;
begin
  if tg_op = 'DELETE' then
    target_question_id := old.question_id;
    target_version := old.version;
  else
    target_question_id := new.question_id;
    target_version := new.version;
  end if;

  -- A version being removed as part of a future privileged maintenance
  -- operation has no remaining option set to validate.
  if not exists (
    select 1
    from public.question_versions qv
    where qv.question_id = target_question_id
      and qv.version = target_version
  ) then
    return null;
  end if;

  select count(*)
    into option_count
  from public.question_options qo
  where qo.question_id = target_question_id
    and qo.version = target_version;

  if option_count <> 4 then
    raise exception 'Question % version % must have exactly four options (found %)',
      target_question_id, target_version, option_count;
  end if;

  select qv.correct_option_id
    into correct_option_id
  from public.question_versions qv
  where qv.question_id = target_question_id
    and qv.version = target_version;

  if not exists (
    select 1
    from public.question_options qo
    where qo.id = correct_option_id
      and qo.question_id = target_question_id
      and qo.version = target_version
  ) then
    raise exception 'Question % version % has no valid correct option',
      target_question_id, target_version;
  end if;

  return null;
end;
$$;

create constraint trigger question_versions_exactly_four_options
after insert or update or delete on public.question_versions
deferrable initially deferred
for each row execute function public.assert_qcm_version_integrity();

create constraint trigger question_options_exactly_four
after insert or update or delete on public.question_options
deferrable initially deferred
for each row execute function public.assert_qcm_version_integrity();

create or replace function public.assert_question_publishable()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  requires_expert boolean;
  option_count integer;
begin
  if new.status <> 'published' then
    return new;
  end if;

  select d.requires_expert_validation
    into requires_expert
  from public.pedagogical_domains d
  where d.track_id = new.track_id
    and d.id = new.domain_id;

  if not found then
    raise exception 'Question domain is missing from the pedagogical catalogue';
  end if;

  select count(*)
    into option_count
  from public.question_options qo
  where qo.question_id = new.id
    and qo.version = new.current_version;

  if option_count <> 4 then
    raise exception 'A published question must have exactly four options';
  end if;

  if not exists (
    select 1
    from public.question_sources qs
    where qs.question_id = new.id
      and qs.version = new.current_version
  ) then
    raise exception 'A published question must have at least one source';
  end if;

  if not exists (
    select 1
    from public.editorial_reviews er
    where er.question_id = new.id
      and er.version = new.current_version
      and er.stage = 'source'
      and er.decision = 'approved'
  ) then
    raise exception 'A published question requires approved source review';
  end if;

  if not exists (
    select 1
    from public.editorial_reviews er
    where er.question_id = new.id
      and er.version = new.current_version
      and er.stage = 'pedagogical'
      and er.decision = 'approved'
  ) then
    raise exception 'A published question requires approved pedagogical review';
  end if;

  if requires_expert and not exists (
    select 1
    from public.editorial_reviews er
    where er.question_id = new.id
      and er.version = new.current_version
      and er.stage = 'expert'
      and er.decision = 'approved'
  ) then
    raise exception 'This domain requires approved expert validation';
  end if;

  return new;
end;
$$;

create trigger questions_require_editorial_validation
before insert or update of status, current_version
on public.questions
for each row execute function public.assert_question_publishable();

-- Question versions and their supporting editorial evidence are append-only.
-- Corrections must create a new version instead of rewriting history.
create or replace function public.reject_qcm_history_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'QCM versions and editorial evidence are immutable; create a new version';
end;
$$;

create trigger question_versions_immutable
before update or delete on public.question_versions
for each row execute function public.reject_qcm_history_mutation();

create trigger question_options_immutable
before update or delete on public.question_options
for each row execute function public.reject_qcm_history_mutation();

create trigger question_sources_immutable
before update or delete on public.question_sources
for each row execute function public.reject_qcm_history_mutation();

create trigger editorial_reviews_immutable
before update or delete on public.editorial_reviews
for each row execute function public.reject_qcm_history_mutation();
