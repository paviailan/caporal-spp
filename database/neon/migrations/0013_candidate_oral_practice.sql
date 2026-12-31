-- Guided, self-declared oral training. No recording, free-text responses or official score.
create table app_private.candidate_oral_practice (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references auth."user"(id) on delete cascade,
  preparation_id uuid not null,
  track_id text not null,
  status text not null check (status in ('in-progress','submitted','expired')),
  guide_version text not null,
  topic_snapshot jsonb not null check (jsonb_typeof(topic_snapshot)='object'),
  started_at timestamptz not null,
  presentation_finished_at timestamptz,
  finished_at timestamptz,
  self_assessment jsonb,
  assessed_at timestamptz,
  foreign key (preparation_id,candidate_id,track_id)
    references app_private.candidate_preparations(id,candidate_id,track) on delete cascade,
  check (presentation_finished_at is null or (presentation_finished_at>=started_at and presentation_finished_at<=started_at+interval '5 minutes')),
  check ((status='in-progress' and finished_at is null) or
    (status='submitted' and finished_at is not null and finished_at>=started_at and finished_at<started_at+interval '15 minutes') or
    (status='expired' and finished_at is not null and finished_at=started_at+interval '15 minutes')),
  check (presentation_finished_at is null or finished_at is null or presentation_finished_at<=finished_at),
  check (self_assessment is null or (
    jsonb_typeof(self_assessment)='object'
    and self_assessment ?& array['presentation','motivation','aptitude','environment']
    and self_assessment-array['presentation','motivation','aptitude','environment']='{}'::jsonb
    and self_assessment->>'presentation' in ('work-on','developing','comfortable')
    and self_assessment->>'motivation' in ('work-on','developing','comfortable')
    and self_assessment->>'aptitude' in ('work-on','developing','comfortable')
    and self_assessment->>'environment' in ('work-on','developing','comfortable')
    and jsonb_typeof(self_assessment->'presentation')='string'
    and jsonb_typeof(self_assessment->'motivation')='string'
    and jsonb_typeof(self_assessment->'aptitude')='string'
    and jsonb_typeof(self_assessment->'environment')='string')),
  check ((self_assessment is null and assessed_at is null) or
    (status<>'in-progress' and self_assessment is not null and jsonb_typeof(self_assessment)='object' and assessed_at is not null and assessed_at>=finished_at))
);
create unique index candidate_oral_practice_active_idx on app_private.candidate_oral_practice(candidate_id,preparation_id) where status='in-progress';
create index candidate_oral_practice_history_idx on app_private.candidate_oral_practice(candidate_id,preparation_id,started_at desc,id);
revoke all on table app_private.candidate_oral_practice from public;
