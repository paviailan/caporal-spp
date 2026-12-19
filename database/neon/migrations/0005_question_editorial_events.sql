-- Immutable audit trail for QCM editorial reviews and publication.
create table app_private.question_editorial_events (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null,
  question_version integer not null,
  actor_id uuid references auth."user"(id) on delete set null,
  event_type text not null check (event_type in ('review_recorded','published')),
  event_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  foreign key (question_id, question_version)
    references app_private.question_versions(question_id, version) on delete restrict
);

create index question_editorial_events_question_idx
  on app_private.question_editorial_events(question_id, question_version, created_at);

revoke all on app_private.question_editorial_events from public;
