-- Keep questions.current_version synchronized whenever a new immutable
-- version is inserted. This check is deferred so the question row can be
-- advanced later in the same transaction.

create or replace function public.assert_inserted_version_is_current()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  current_version integer;
  highest_version integer;
begin
  select q.current_version
    into current_version
  from public.questions q
  where q.id = new.question_id;

  select max(qv.version)
    into highest_version
  from public.question_versions qv
  where qv.question_id = new.question_id;

  if current_version is distinct from highest_version then
    raise exception 'New QCM version must become the question current_version in the same transaction';
  end if;

  return null;
end;
$$;

create constraint trigger inserted_question_version_must_be_current
after insert on public.question_versions
deferrable initially deferred
for each row execute function public.assert_inserted_version_is_current();
