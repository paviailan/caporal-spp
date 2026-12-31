-- Version-scoped candidate feedback; independent from ordinary QCM reporting.
create table app_private.content_reports(
 id uuid primary key default gen_random_uuid(),
 reporter_id uuid not null references auth."user"(id) on delete restrict,
 preparation_id uuid not null,
 track_id text not null check(track_id in ('external-classic','external-spv')),
 kind text not null check(kind in ('lesson','timed-question','mock-question','diagnostic-question','annale','oral-topic','physical-format')),
 target_key text not null check(length(btrim(target_key)) between 1 and 120),
 version_ref text not null check(length(btrim(version_ref)) between 1 and 80),
 item_key text not null default '' check(length(item_key)<=120),
 title text not null check(length(btrim(title)) between 1 and 3000),
 category text not null check(category in ('incorrect','ambiguous','outdated','source','technical','other')),
 description text not null check(length(btrim(description)) between 1 and 2000),
 created_at timestamptz not null default clock_timestamp(),
 foreign key(preparation_id,reporter_id,track_id) references app_private.candidate_preparations(id,candidate_id,track) on delete restrict,
 unique(reporter_id,track_id,kind,target_key,version_ref,item_key)
);
create index content_reports_queue_idx on app_private.content_reports(created_at desc,id desc);
create index content_reports_owner_idx on app_private.content_reports(reporter_id,created_at desc,id desc);
create table app_private.content_report_resolutions(
 report_id uuid primary key references app_private.content_reports(id) on delete restrict,
 resolved_by uuid not null references auth."user"(id) on delete restrict,
 resolution text not null check(length(btrim(resolution)) between 1 and 2000),
 resolved_at timestamptz not null default clock_timestamp()
);
create function app_private.guard_content_report_resolution() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
begin
 perform 1 from app_private.user_roles where user_id=new.resolved_by and role in ('editor','admin') and revoked_at is null for share;
 if not found then raise exception 'qualified editorial role required' using errcode='42501';end if;
 if exists(select from app_private.content_reports where id=new.report_id and reporter_id=new.resolved_by) then raise exception 'cannot close own report' using errcode='42501';end if;
 new.resolved_at=clock_timestamp();return new;
end $$;
create trigger guard_content_report_resolution before insert on app_private.content_report_resolutions for each row execute function app_private.guard_content_report_resolution();
create function app_private.prevent_content_report_mutation() returns trigger language plpgsql set search_path=pg_catalog,app_private as $$
begin raise exception 'content feedback is immutable' using errcode='23514';end $$;
create trigger prevent_content_report_update before update or delete on app_private.content_reports for each row execute function app_private.prevent_content_report_mutation();
create trigger prevent_content_resolution_update before update or delete on app_private.content_report_resolutions for each row execute function app_private.prevent_content_report_mutation();
revoke all on app_private.content_reports,app_private.content_report_resolutions from public;
revoke all on function app_private.guard_content_report_resolution(),app_private.prevent_content_report_mutation() from public;
