-- Original exam drafts and their answer keys are not committed to the public repo.
-- No candidate grants, publication state or update path in this tranche.
create table app_private.full_mock_subject_drafts (
  subject_id text not null check(subject_id ~ '^[a-z0-9-]{1,100}$'),
  version integer not null check(version>0),
  track text not null check(track='external-classic'),
  content jsonb not null check(jsonb_typeof(content)='object'),
  created_at timestamptz not null default clock_timestamp(),
  primary key(subject_id,version),
  check((content->>'id') is not distinct from subject_id),
  check((content->>'version') is not distinct from version::text),
  check((content->>'track') is not distinct from track),
  check((content->>'status') is not distinct from 'draft'),
  check(jsonb_typeof(content->'parts') is not distinct from 'array')
);
revoke all on table app_private.full_mock_subject_drafts from public;
create function app_private.guard_full_mock_draft_immutable() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
begin
  raise exception 'full mock draft versions are immutable' using errcode='23514';
end $$;
create trigger guard_full_mock_draft_immutable before update or delete on app_private.full_mock_subject_drafts
for each row execute function app_private.guard_full_mock_draft_immutable();
