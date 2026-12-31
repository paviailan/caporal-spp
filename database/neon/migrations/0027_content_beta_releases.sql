-- Provisional learner access is not editorial validation or official publication.
-- The operator, after explicit owner authorization, inserts exact release IDs.
create table app_private.content_beta_releases(
 kind text not null check(kind in ('question','lesson','mock')),
 track_id text not null check(track_id in ('external-classic','external-spv')),
 target_key text not null check(target_key ~ '^[a-z0-9-]{1,100}$'),
 version integer not null check(version>0),
 release_basis text not null default 'owner-authorized-beta' check(release_basis='owner-authorized-beta'),
 release_note text not null check(length(btrim(release_note)) between 1 and 500),
 released_at timestamptz not null default clock_timestamp(),
 primary key(kind,track_id,target_key,version)
);
create table app_private.content_beta_withdrawals(
 kind text not null,track_id text not null,target_key text not null,version integer not null,
 reason text not null check(length(btrim(reason)) between 1 and 500),withdrawn_at timestamptz not null default clock_timestamp(),
 primary key(kind,track_id,target_key,version),
 foreign key(kind,track_id,target_key,version) references app_private.content_beta_releases(kind,track_id,target_key,version) on delete restrict
);
-- Eligibility fails closed on a rejection, withdrawal, promotion or newer revision.
-- No draft body or correction is selected by this view.
create view app_private.eligible_content_beta as
 select 'question'::text as kind,q.track_id,q.id::text as target_key,q.current_version as version
 from app_private.questions q join app_private.question_versions v on v.question_id=q.id and v.version=q.current_version
 where q.status='draft' and exists(select from app_private.question_sources s where s.question_id=q.id and s.version=v.version)
 and (select count(*) from app_private.question_options o where o.question_id=q.id and o.version=v.version)=4
 and not exists(select from app_private.editorial_reviews r where r.question_id=q.id and r.version=v.version and r.decision='rejected')
 union all
 select 'lesson'::text,l.track_id,l.id::text,l.version from app_private.lesson_versions l
 where l.status='draft' and case when jsonb_typeof(l.content->'sources')='array' then jsonb_array_length(l.content->'sources')>0 and not exists(select from jsonb_array_elements(l.content->'sources') src where jsonb_typeof(src)<>'object' or length(btrim(coalesce(src->>'title','')))=0 or length(btrim(coalesce(src->>'reference','')))=0 or coalesce(src->>'url','') not like 'https://%') else false end
 and not exists(select from app_private.lesson_versions n where n.track_id=l.track_id and n.chapter_id=l.chapter_id and n.version>l.version)
 and not exists(select from app_private.lesson_reviews r where r.lesson_version_id=l.id and r.decision='rejected')
 union all
 select 'mock'::text,d.track,d.subject_id,d.version from app_private.full_mock_subject_drafts d
 where case when jsonb_typeof(d.content->'sources')='array' then jsonb_array_length(d.content->'sources')>=4 and not exists(select from jsonb_array_elements(d.content->'sources') src where jsonb_typeof(src)<>'object' or length(btrim(coalesce(src->>'title','')))=0 or length(btrim(coalesce(src->>'reference','')))=0 or coalesce(src->>'url','') not like 'https://%') else false end
 and not exists(select from app_private.full_mock_subject_drafts n where n.subject_id=d.subject_id and n.version>d.version)
 and not exists(select from app_private.full_mock_subject_reviews r where r.subject_id=d.subject_id and r.version=d.version and r.decision='rejected')
 and not exists(select from app_private.full_mock_subject_publications p where p.subject_id=d.subject_id and p.version=d.version);
create view app_private.active_content_beta_releases as
 select r.kind,r.track_id,r.target_key,r.version,r.released_at
 from app_private.content_beta_releases r join app_private.eligible_content_beta e using(kind,track_id,target_key,version)
 where not exists(select from app_private.content_beta_withdrawals w where w.kind=r.kind and w.track_id=r.track_id and w.target_key=r.target_key and w.version=r.version);
create function app_private.guard_content_beta_insert() returns trigger language plpgsql set search_path=pg_catalog,app_private as $$
begin
 if not exists(select from app_private.eligible_content_beta e where e.kind=new.kind and e.track_id=new.track_id and e.target_key=new.target_key and e.version=new.version) then
 raise exception 'provisional release requires exact eligible draft with sources' using errcode='23514';end if;
 new.released_at=clock_timestamp();return new;
end $$;
create trigger guard_content_beta_insert before insert on app_private.content_beta_releases for each row execute function app_private.guard_content_beta_insert();
create function app_private.prevent_content_beta_mutation() returns trigger language plpgsql set search_path=pg_catalog,app_private as $$
begin raise exception 'provisional release records are immutable' using errcode='23514';end $$;
create trigger guard_content_beta_immutable before update or delete on app_private.content_beta_releases for each row execute function app_private.prevent_content_beta_mutation();
create trigger guard_content_beta_withdrawal_immutable before update or delete on app_private.content_beta_withdrawals for each row execute function app_private.prevent_content_beta_mutation();
revoke all on app_private.content_beta_releases,app_private.content_beta_withdrawals,app_private.eligible_content_beta,app_private.active_content_beta_releases from public;
revoke all on function app_private.guard_content_beta_insert(),app_private.prevent_content_beta_mutation() from public;
-- Keep provisional reports category separate from normal published content.
alter table app_private.content_reports drop constraint content_reports_kind_check,
 add constraint content_reports_kind_check check(kind in ('lesson','timed-question','mock-question','diagnostic-question','annale','oral-topic','physical-format','beta-lesson','beta-question','beta-mock-question'));
