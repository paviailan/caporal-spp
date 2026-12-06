-- Force new candidate reports into the open state and derive their
-- snapshot/timestamps from trusted database records.

create or replace function public.snapshot_question_report_prompt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  expected_prompt text;
  issued public.issued_questions%rowtype;
begin
  select *
    into issued
  from public.issued_questions iq
  where iq.id = new.issued_question_id
  for share;

  if not found then
    raise exception 'Question delivery does not exist';
  end if;

  if issued.candidate_id <> new.reporter_id
    or issued.question_id <> new.question_id
    or issued.question_version <> new.question_version then
    raise exception 'Report does not match the candidate question delivery';
  end if;

  select qv.prompt
    into expected_prompt
  from public.question_versions qv
  where qv.question_id = issued.question_id
    and qv.version = issued.question_version;

  if not found then
    raise exception 'Reported question version does not exist';
  end if;

  new.prompt_snapshot := expected_prompt;
  new.status := 'open';
  new.decision := null;
  new.admin_comment := null;
  new.resolved_by := null;
  new.reviewed_at := null;
  new.resolved_at := null;
  new.created_at := now();

  return new;
end;
$$;
