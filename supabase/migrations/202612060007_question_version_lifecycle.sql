-- Every new question version is appended sequentially. If the question was
-- published, it is automatically withdrawn from candidate practice until the
-- new version receives the required editorial validations.

create or replace function public.prepare_new_question_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  latest_version integer;
  current_status public.question_status;
begin
  select q.status
    into current_status
  from public.questions q
  where q.id = new.question_id
  for update;

  if not found then
    raise exception 'Question does not exist';
  end if;

  select max(qv.version)
    into latest_version
  from public.question_versions qv
  where qv.question_id = new.question_id;

  if latest_version is null then
    if new.version <> 1 then
      raise exception 'The first question version must be version 1';
    end if;
  elsif new.version <> latest_version + 1 then
    raise exception 'Question versions must be appended sequentially';
  end if;

  update public.questions
  set current_version = new.version,
      status = case
        when current_status = 'published' then 'update_needed'::public.question_status
        else current_status
      end,
      updated_at = now()
  where id = new.question_id;

  return new;
end;
$$;

create trigger question_versions_append_only_sequence
before insert on public.question_versions
for each row execute function public.prepare_new_question_version();
