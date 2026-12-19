-- Candidate-owned profiles and preparation settings for the Neon/Better Auth runtime.
-- Apply after Better Auth and migrations 0001–0005. Never apply automatically.

create table app_private.candidate_profiles (
  id uuid primary key references auth."user"(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint candidate_profiles_updated_after_created check (updated_at >= created_at)
);

create table app_private.candidate_preparations (
  id uuid primary key default gen_random_uuid(),
  candidate_id uuid not null references app_private.candidate_profiles(id) on delete cascade,
  track text not null references app_private.exam_tracks(id),
  status text not null default 'active' check (status in ('active','paused','archived')),
  target_exam_date date,
  weekly_availability jsonb not null
    check (
      case
        when jsonb_typeof(weekly_availability) = 'array'
          then jsonb_array_length(weekly_availability) between 1 and 7
        else false
      end
    ),
  weekly_target_minutes integer not null check (weekly_target_minutes between 20 and 4200),
  physical_preparation_enabled boolean not null default false,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint candidate_preparations_updated_after_created check (updated_at >= created_at)
);

create unique index candidate_preparations_one_active_idx
  on app_private.candidate_preparations(candidate_id)
  where status = 'active';
create index candidate_preparations_candidate_created_idx
  on app_private.candidate_preparations(candidate_id, created_at desc);

comment on table app_private.candidate_profiles is
  'Minimal private candidate profile. The primary key is the Better Auth user ID.';
comment on table app_private.candidate_preparations is
  'Candidate-owned competition preparation settings. One active preparation per candidate.';
comment on column app_private.candidate_preparations.weekly_availability is
  'JSON array of {weekday, minutes}; strict shape and capacity are validated by the server domain model.';

revoke all on table app_private.candidate_profiles from public;
revoke all on table app_private.candidate_preparations from public;
