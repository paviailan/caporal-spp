-- Caporal SPP — QCM core schema
-- Draft migration only. Do not apply to a remote database without explicit approval.
-- Requires Supabase Auth (auth.users) and PostgreSQL pgcrypto.

create extension if not exists pgcrypto;

create type public.app_role as enum (
  'candidate',
  'editor',
  'expert_validator',
  'admin'
);

create type public.question_status as enum (
  'draft',
  'source_check',
  'pedagogical_review',
  'expert_validation',
  'published',
  'update_needed',
  'suspended',
  'archived'
);

create type public.question_source_type as enum (
  'official_regulatory',
  'institutional',
  'pedagogical',
  'original_content',
  'verified_complementary'
);

create type public.review_stage as enum ('source', 'pedagogical', 'expert');
create type public.review_decision as enum ('approved', 'rejected');
create type public.practice_session_status as enum ('active', 'completed', 'abandoned');
create type public.question_report_status as enum ('open', 'in_review', 'resolved');
create type public.question_report_category as enum (
  'incorrect_answer',
  'ambiguous_wording',
  'multiple_valid_answers',
  'outdated_reference',
  'incorrect_explanation',
  'calculation_error',
  'other'
);
create type public.question_report_decision as enum (
  'confirmed_no_change',
  'corrected',
  'suspended',
  'rejected',
  'duplicate'
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_display_name_length check (
    display_name is null or char_length(display_name) between 1 and 80
  )
);

create table public.user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.exam_tracks (
  id text primary key,
  label text not null,
  is_active boolean not null default true,
  constraint exam_tracks_id_check check (id in ('external-classic', 'external-spv'))
);

insert into public.exam_tracks (id, label) values
  ('external-classic', 'Concours externe classique'),
  ('external-spv', 'Concours externe réservé aux SPV');

create table public.pedagogical_domains (
  track_id text not null references public.exam_tracks(id),
  id text not null,
  label text not null,
  requires_expert_validation boolean not null default false,
  primary key (track_id, id)
);

create table public.pedagogical_chapters (
  track_id text not null,
  domain_id text not null,
  id text not null,
  label text not null,
  primary key (track_id, domain_id, id),
  foreign key (track_id, domain_id)
    references public.pedagogical_domains(track_id, id)
);

create table public.learning_objectives (
  track_id text not null,
  domain_id text not null,
  chapter_id text not null,
  id text not null,
  label text not null,
  primary key (track_id, domain_id, chapter_id, id),
  foreign key (track_id, domain_id, chapter_id)
    references public.pedagogical_chapters(track_id, domain_id, id)
);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  stable_key text not null unique,
  track_id text not null references public.exam_tracks(id),
  domain_id text not null,
  chapter_id text not null,
  learning_objective_id text not null,
  status public.question_status not null default 'draft',
  current_version integer not null default 1 check (current_version > 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (track_id, domain_id, chapter_id, learning_objective_id)
    references public.learning_objectives(track_id, domain_id, chapter_id, id),
  unique (id, track_id)
);

create table public.question_versions (
  question_id uuid not null references public.questions(id) on delete restrict,
  version integer not null check (version > 0),
  prompt text not null check (length(btrim(prompt)) > 0),
  explanation text not null check (length(btrim(explanation)) > 0),
  difficulty smallint not null check (difficulty between 1 and 4),
  estimated_seconds integer not null check (estimated_seconds between 10 and 3600),
  correct_option_id uuid not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (question_id, version)
);

create table public.question_options (
  id uuid not null default gen_random_uuid(),
  question_id uuid not null,
  version integer not null,
  option_text text not null check (length(btrim(option_text)) > 0),
  position smallint not null check (position between 1 and 4),
  primary key (id, question_id, version),
  unique (question_id, version, position),
  foreign key (question_id, version)
    references public.question_versions(question_id, version) on delete restrict
);

alter table public.question_versions
  add constraint question_versions_correct_option_fk
  foreign key (correct_option_id, question_id, version)
  references public.question_options(id, question_id, version)
  deferrable initially deferred;

create table public.question_sources (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null,
  version integer not null,
  source_type public.question_source_type not null,
  title text not null check (length(btrim(title)) > 0),
  issuer text not null check (length(btrim(issuer)) > 0),
  reference text not null check (length(btrim(reference)) > 0),
  url text,
  published_at date,
  verified_at date not null,
  license_note text,
  created_at timestamptz not null default now(),
  foreign key (question_id, version)
    references public.question_versions(question_id, version) on delete restrict,
  constraint question_sources_https check (url is null or url like 'https://%')
);

create table public.editorial_reviews (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null,
  version integer not null,
  stage public.review_stage not null,
  decision public.review_decision not null,
  reviewer_id uuid not null references auth.users(id) on delete restrict,
  comment text,
  reviewed_at timestamptz not null default now(),
  foreign key (question_id, version)
    references public.question_versions(question_id, version) on delete restrict,
  unique (question_id, version, stage)
);

create table public.practice_sessions (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references auth.users(id) on delete cascade,
  track_id text not null references public.exam_tracks(id),
  status public.practice_session_status not null default 'active',
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (id, candidate_id),
  constraint practice_session_completion check (
    (status = 'active' and completed_at is null)
    or (status <> 'active' and completed_at is not null)
  )
);

create table public.issued_questions (
  id uuid primary key default gen_random_uuid(),
  delivery_token uuid not null unique default gen_random_uuid(),
  session_id uuid not null,
  candidate_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null,
  question_version integer not null,
  issued_at timestamptz not null default now(),
  consumed_at timestamptz,
  foreign key (session_id, candidate_id)
    references public.practice_sessions(id, candidate_id) on delete cascade,
  foreign key (question_id, question_version)
    references public.question_versions(question_id, version) on delete restrict,
  unique (id, candidate_id),
  unique (id, session_id, candidate_id)
);

create table public.practice_attempts (
  id uuid primary key default gen_random_uuid(),
  issued_question_id uuid not null unique,
  session_id uuid not null,
  candidate_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null,
  question_version integer not null,
  selected_option_id uuid not null,
  is_correct boolean not null,
  idempotency_key uuid not null,
  error_category text,
  answered_at timestamptz not null default now(),
  invalidated_at timestamptz,
  technical_interruption boolean not null default false,
  foreign key (issued_question_id, session_id, candidate_id)
    references public.issued_questions(id, session_id, candidate_id) on delete restrict,
  foreign key (question_id, question_version)
    references public.question_versions(question_id, version) on delete restrict,
  foreign key (selected_option_id, question_id, question_version)
    references public.question_options(id, question_id, version) on delete restrict,
  unique (candidate_id, idempotency_key),
  constraint practice_attempt_error_category check (
    error_category is null or error_category in (
      'knowledge-gap', 'confusion', 'calculation', 'misreading', 'reasoning', 'rushed'
    )
  )
);

create table public.question_reports (
  id uuid primary key default gen_random_uuid(),
  issued_question_id uuid not null,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  question_id uuid not null,
  question_version integer not null,
  prompt_snapshot text not null,
  category public.question_report_category not null,
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  suggested_answer text check (
    suggested_answer is null or char_length(suggested_answer) between 1 and 1000
  ),
  status public.question_report_status not null default 'open',
  decision public.question_report_decision,
  admin_comment text,
  resolved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  resolved_at timestamptz,
  foreign key (issued_question_id, reporter_id)
    references public.issued_questions(id, candidate_id) on delete restrict,
  foreign key (question_id, question_version)
    references public.question_versions(question_id, version) on delete restrict,
  constraint question_report_resolution_consistency check (
    (status <> 'resolved' and decision is null and resolved_at is null and resolved_by is null)
    or
    (status = 'resolved' and decision is not null and resolved_at is not null and resolved_by is not null)
  )
);

create table public.question_report_events (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.question_reports(id) on delete restrict,
  actor_id uuid references auth.users(id) on delete set null,
  event_type text not null check (event_type in ('created', 'review_started', 'resolved')),
  event_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index questions_track_status_idx on public.questions(track_id, status);
create index questions_chapter_idx on public.questions(track_id, chapter_id);
create index practice_sessions_candidate_started_idx on public.practice_sessions(candidate_id, started_at desc);
create index issued_questions_candidate_session_idx on public.issued_questions(candidate_id, session_id);
create index practice_attempts_candidate_answered_idx on public.practice_attempts(candidate_id, answered_at desc);
create index practice_attempts_chapter_idx on public.practice_attempts(candidate_id, question_id, answered_at desc);
create index question_reports_status_created_idx on public.question_reports(status, created_at desc);
create index question_reports_reporter_created_idx on public.question_reports(reporter_id, created_at desc);

-- The application server owns writes to editorial data, answer keys, issuance,
-- attempts and reports. RLS is enabled now; narrowly scoped read policies are
-- added only for candidate-owned records. No client-side role can write roles.
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.exam_tracks enable row level security;
alter table public.pedagogical_domains enable row level security;
alter table public.pedagogical_chapters enable row level security;
alter table public.learning_objectives enable row level security;
alter table public.questions enable row level security;
alter table public.question_versions enable row level security;
alter table public.question_options enable row level security;
alter table public.question_sources enable row level security;
alter table public.editorial_reviews enable row level security;
alter table public.practice_sessions enable row level security;
alter table public.issued_questions enable row level security;
alter table public.practice_attempts enable row level security;
alter table public.question_reports enable row level security;
alter table public.question_report_events enable row level security;

create policy "profiles_select_own"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "exam_tracks_read_authenticated"
  on public.exam_tracks for select to authenticated
  using (is_active);

create policy "candidate_sessions_select_own"
  on public.practice_sessions for select to authenticated
  using (candidate_id = (select auth.uid()));

create policy "candidate_attempts_select_own"
  on public.practice_attempts for select to authenticated
  using (candidate_id = (select auth.uid()));

create policy "candidate_reports_select_own"
  on public.question_reports for select to authenticated
  using (reporter_id = (select auth.uid()));

-- No direct client policies are intentionally defined for:
-- user_roles, pedagogical content, questions/answer keys, sources, reviews,
-- issued_questions, report creation/resolution, or audit events. Those
-- operations must go through authenticated server routes with authorization,
-- validation, transactions and rate limiting.

revoke all on public.user_roles from anon, authenticated;
revoke all on public.question_versions, public.question_options,
  public.question_sources, public.editorial_reviews, public.issued_questions,
  public.question_report_events from anon, authenticated;
