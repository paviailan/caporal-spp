-- Apply only after Better Auth has created auth."user" in the auth schema.
-- This migration is source-controlled only; it is not executed against Neon here.

create schema if not exists app_private;

create table app_private.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth."user"(id) on delete cascade,
  role text not null check (role in ('candidate', 'editor', 'expert_validator', 'admin')),
  granted_at timestamptz not null default now(),
  granted_by uuid references auth."user"(id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references auth."user"(id) on delete set null,
  constraint user_roles_revocation_pair check (
    (revoked_at is null and revoked_by is null)
    or (revoked_at is not null)
  )
);

create unique index user_roles_one_active_assignment
  on app_private.user_roles (user_id, role)
  where revoked_at is null;

create index user_roles_active_by_user
  on app_private.user_roles (user_id, role)
  where revoked_at is null;

comment on table app_private.user_roles is
  'Private server-managed application roles. Never expose through public APIs or client metadata.';

comment on column app_private.user_roles.granted_by is
  'Trusted administrator or provisioning actor; null for system-assigned candidate role.';

revoke all on schema app_private from public;
revoke all on table app_private.user_roles from public;

-- Every new Better Auth account receives the least-privileged candidate role.
create or replace function app_private.assign_default_candidate_role()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, app_private
as $$
begin
  insert into app_private.user_roles (user_id, role)
  values (new.id, 'candidate')
  on conflict (user_id, role) where revoked_at is null do nothing;
  return new;
end;
$$;

revoke all on function app_private.assign_default_candidate_role() from public;

drop trigger if exists better_auth_assign_candidate_role on auth."user";
create trigger better_auth_assign_candidate_role
after insert on auth."user"
for each row execute function app_private.assign_default_candidate_role();

-- Backfill existing accounts without granting any privileged role.
insert into app_private.user_roles (user_id, role)
select u.id, 'candidate'
from auth."user" as u
where not exists (
  select 1
  from app_private.user_roles as ur
  where ur.user_id = u.id
    and ur.role = 'candidate'
    and ur.revoked_at is null
);
