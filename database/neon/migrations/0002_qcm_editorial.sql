-- Caporal SPP — standard PostgreSQL editorial QCM storage for Neon.
-- This is intentionally separate from Supabase migrations and is never auto-applied.
-- Requires Better Auth schema auth and migration 0001_editorial_roles.sql.

create table app_private.exam_tracks (
  id text primary key check (id in ('external-classic', 'external-spv')),
  label text not null,
  is_active boolean not null default true
);

insert into app_private.exam_tracks (id, label) values
  ('external-classic', 'Concours externe classique'),
  ('external-spv', 'Concours externe réservé aux SPV')
on conflict (id) do nothing;

create table app_private.pedagogical_domains (
  track_id text not null references app_private.exam_tracks(id),
  id text not null,
  label text not null,
  requires_expert_validation boolean not null default false,
  primary key (track_id, id)
);

create table app_private.pedagogical_chapters (
  track_id text not null,
  domain_id text not null,
  id text not null,
  label text not null,
  primary key (track_id, domain_id, id),
  foreign key (track_id, domain_id)
    references app_private.pedagogical_domains(track_id, id)
);

create table app_private.learning_objectives (
  track_id text not null,
  domain_id text not null,
  chapter_id text not null,
  id text not null,
  label text not null,
  primary key (track_id, domain_id, chapter_id, id),
  foreign key (track_id, domain_id, chapter_id)
    references app_private.pedagogical_chapters(track_id, domain_id, id)
);

create table app_private.questions (
  id uuid primary key default gen_random_uuid(),
  stable_key text not null unique,
  track_id text not null references app_private.exam_tracks(id),
  domain_id text not null,
  chapter_id text not null,
  learning_objective_id text not null,
  status text not null default 'draft'
    check (status in ('draft','source_check','pedagogical_review','expert_validation','published','update_needed','suspended','archived')),
  current_version integer not null default 1 check (current_version > 0),
  created_by uuid references auth."user"(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (track_id, domain_id, chapter_id, learning_objective_id)
    references app_private.learning_objectives(track_id, domain_id, chapter_id, id),
  unique (id, track_id)
);

create table app_private.question_versions (
  question_id uuid not null references app_private.questions(id) on delete restrict,
  version integer not null check (version > 0),
  prompt text not null check (length(btrim(prompt)) > 0),
  explanation text not null check (length(btrim(explanation)) > 0),
  difficulty smallint not null check (difficulty between 1 and 4),
  estimated_seconds integer not null check (estimated_seconds between 10 and 3600),
  correct_option_id uuid not null,
  created_by uuid references auth."user"(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (question_id, version)
);

create table app_private.question_options (
  id uuid not null default gen_random_uuid(),
  question_id uuid not null,
  version integer not null,
  option_text text not null check (length(btrim(option_text)) > 0),
  position smallint not null check (position between 1 and 4),
  primary key (id, question_id, version),
  unique (question_id, version, position),
  foreign key (question_id, version)
    references app_private.question_versions(question_id, version) on delete restrict
);

alter table app_private.question_versions
  add constraint question_versions_correct_option_fk
  foreign key (correct_option_id, question_id, version)
  references app_private.question_options(id, question_id, version)
  deferrable initially deferred;

create table app_private.question_sources (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null,
  version integer not null,
  source_type text not null check (source_type in ('official_regulatory','institutional','pedagogical','original_content','verified_complementary')),
  title text not null check (length(btrim(title)) > 0),
  issuer text not null check (length(btrim(issuer)) > 0),
  reference text not null check (length(btrim(reference)) > 0),
  url text check (url is null or url like 'https://%'),
  published_at date,
  verified_at date not null,
  license_note text,
  created_at timestamptz not null default now(),
  foreign key (question_id, version)
    references app_private.question_versions(question_id, version) on delete restrict
);

create table app_private.editorial_reviews (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null,
  version integer not null,
  stage text not null check (stage in ('source','pedagogical','expert')),
  decision text not null check (decision in ('approved','rejected')),
  reviewer_id uuid not null references auth."user"(id) on delete restrict,
  comment text,
  reviewed_at timestamptz not null default now(),
  foreign key (question_id, version)
    references app_private.question_versions(question_id, version) on delete restrict,
  unique (question_id, version, stage)
);

create table app_private.question_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth."user"(id) on delete cascade,
  question_id uuid not null,
  question_version integer not null,
  prompt_snapshot text not null,
  category text not null check (category in ('incorrect_answer','ambiguous_wording','multiple_valid_answers','outdated_reference','incorrect_explanation','calculation_error','other')),
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  suggested_answer text check (suggested_answer is null or char_length(suggested_answer) between 1 and 1000),
  status text not null default 'open' check (status in ('open','in_review','resolved')),
  decision text check (decision is null or decision in ('confirmed_no_change','corrected','suspended','rejected','duplicate')),
  admin_comment text,
  reviewed_at timestamptz,
  resolved_by uuid references auth."user"(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (question_id, question_version)
    references app_private.question_versions(question_id, version) on delete restrict,
  constraint question_report_resolution_consistency check (
    (status <> 'resolved' and decision is null and resolved_at is null and resolved_by is null)
    or (status = 'resolved' and decision is not null and resolved_at is not null and resolved_by is not null)
  )
);

create table app_private.question_report_events (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references app_private.question_reports(id) on delete restrict,
  actor_id uuid references auth."user"(id) on delete set null,
  event_type text not null check (event_type in ('created','review_started','resolved')),
  event_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index questions_track_status_idx on app_private.questions(track_id, status);
create index question_reports_status_created_idx on app_private.question_reports(status, created_at desc);
create index question_reports_reporter_created_idx on app_private.question_reports(reporter_id, created_at desc);
create index question_report_events_report_idx on app_private.question_report_events(report_id, created_at);

revoke all on all tables in schema app_private from public;
revoke all on all sequences in schema app_private from public;
