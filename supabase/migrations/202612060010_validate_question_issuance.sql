-- Validate each question issuance against the active session and the
-- currently published version. All server-controlled issuance metadata is
-- assigned inside PostgreSQL.

create or replace function public.validate_question_issuance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  session_track text;
  session_status public.practice_session_status;
  question_track text;
  question_status public.question_status;
  current_question_version integer;
begin
  select ps.track_id, ps.status
    into session_track, session_status
  from public.practice_sessions ps
  where ps.id = new.session_id
    and ps.candidate_id = new.candidate_id
  for share;

  if not found or session_status <> 'active' then
    raise exception 'An active candidate-owned practice session is required';
  end if;

  select q.track_id, q.status, q.current_version
    into question_track, question_status, current_question_version
  from public.questions q
  where q.id = new.question_id
  for share;

  if not found or question_status <> 'published' then
    raise exception 'Only published questions can be issued';
  end if;

  if session_track <> question_track or new.track_id <> question_track then
    raise exception 'Question and practice session tracks do not match';
  end if;

  if new.question_version <> current_question_version then
    raise exception 'Only the currently published question version can be issued';
  end if;

  new.track_id := question_track;
  new.issued_at := now();
  new.consumed_at := null;
  new.delivery_token := gen_random_uuid();

  return new;
end;
$$;

create trigger issued_questions_validate_before_insert
before insert on public.issued_questions
for each row execute function public.validate_question_issuance();
