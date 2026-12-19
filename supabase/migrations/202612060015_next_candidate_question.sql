-- Atomic server-side selection and issuance of the next published QCM.
-- Selection is constrained to the candidate session's track and never repeats
-- a question already issued in that session. Optional filters support focused practice.
create index if not exists questions_published_selection_idx
  on public.questions(track_id, domain_id, chapter_id, id)
  where status = 'published';

create or replace function public.issue_next_candidate_practice_question(
  p_candidate_id uuid,
  p_session_id uuid,
  p_domain_id text default null,
  p_chapter_id text default null,
  p_difficulty smallint default null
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
  selected_question_id uuid;
begin
  if p_candidate_id is null or p_session_id is null then
    raise exception 'Authenticated candidate and session IDs are required';
  end if;

  if p_difficulty is not null and p_difficulty not between 1 and 4 then
    raise exception 'Question difficulty must be between 1 and 4';
  end if;

  -- Serialize selection within one session so parallel requests cannot issue
  -- the same question twice. The underlying issuance RPC rechecks all guards.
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

  -- Stable per-session shuffle: deterministic for a session, varied across sessions.
  -- Previously seen questions may reappear in later sessions for spaced review.
  select q.id
    into selected_question_id
  from public.questions q
  join public.question_versions qv
    on qv.question_id = q.id
   and qv.version = q.current_version
  where q.track_id = session_row.track_id
    and q.status = 'published'
    and (p_domain_id is null or q.domain_id = p_domain_id)
    and (p_chapter_id is null or q.chapter_id = p_chapter_id)
    and (p_difficulty is null or qv.difficulty = p_difficulty)
    and not exists (
      select 1
      from public.issued_questions iq
      where iq.session_id = p_session_id
        and iq.candidate_id = p_candidate_id
        and iq.question_id = q.id
    )
  order by pg_catalog.md5(p_session_id::text || q.id::text), q.id
  limit 1;

  if selected_question_id is null then
    return;
  end if;

  return query
  select issued.*
  from public.issue_candidate_practice_question(
    p_candidate_id, p_session_id, selected_question_id
  ) issued;
end;
$$;

revoke all on function public.issue_next_candidate_practice_question(uuid, uuid, text, text, smallint)
  from public, anon, authenticated;
grant execute on function public.issue_next_candidate_practice_question(uuid, uuid, text, text, smallint)
  to service_role;
