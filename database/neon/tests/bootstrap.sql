create schema if not exists auth;
create table auth."user" (
  id uuid primary key,
  name text not null default 'Candidate',
  email text unique not null,
  "emailVerified" boolean not null default false,
  image text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
-- Better Auth live session proof for feedback moderation.
create table auth.session (
 id uuid primary key default gen_random_uuid(),
 "expiresAt" timestamptz not null,
 token text not null unique,
 "createdAt" timestamptz not null default now(),
 "updatedAt" timestamptz not null default now(),
 "ipAddress" text,
 "userAgent" text,
 "userId" uuid not null references auth."user"(id) on delete cascade
);
