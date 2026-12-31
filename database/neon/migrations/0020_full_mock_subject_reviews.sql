-- Editorial decisions are append-only and bind to the exact private subject version.
alter table app_private.full_mock_subject_drafts
  add column authored_by uuid references auth."user"(id),
  add constraint full_mock_revision_author_required check(version=1 or authored_by is not null);
create table app_private.full_mock_subject_reviews (
  subject_id text not null,
  version integer not null,
  stage text not null check(stage in ('source','pedagogical')),
  decision text not null check(decision in ('approved','rejected')),
  reviewer_id uuid not null references auth."user"(id),
  comment text check(comment is null or (char_length(btrim(comment)) between 1 and 2000 and comment=btrim(comment) and comment ~ '[^[:space:]]')),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(subject_id,version,stage),
  foreign key(subject_id,version) references app_private.full_mock_subject_drafts(subject_id,version),
  check(decision<>'rejected' or comment is not null)
);
revoke all on table app_private.full_mock_subject_reviews from public;
-- Serialize new versions and reviews of the same subject, including direct inserts.
create function app_private.lock_full_mock_subject(subject text) returns void
language sql set search_path=pg_catalog,app_private as $$
 select pg_advisory_xact_lock(hashtextextended('full-mock:'||subject,0))
$$;
create function app_private.guard_full_mock_draft_insert() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare previous integer;
begin
 perform app_private.lock_full_mock_subject(new.subject_id);
 select max(version) into previous from app_private.full_mock_subject_drafts where subject_id=new.subject_id;
 if new.version<>coalesce(previous,0)+1 then raise exception 'mock version must follow latest' using errcode='23514'; end if;
 if new.authored_by is not null then
  perform 1 from app_private.user_roles where user_id=new.authored_by and role in ('editor','admin') and revoked_at is null for share;
  if not found then raise exception 'unauthorized mock author' using errcode='42501'; end if;
 end if;
 return new;
end $$;
create trigger guard_full_mock_draft_insert before insert on app_private.full_mock_subject_drafts
for each row execute function app_private.guard_full_mock_draft_insert();
create function app_private.guard_full_mock_review_insert() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare current_version integer; author_id uuid;
begin
 perform app_private.lock_full_mock_subject(new.subject_id);
 select version,authored_by into current_version,author_id from app_private.full_mock_subject_drafts
   where subject_id=new.subject_id order by version desc limit 1 for share;
 if not found or current_version<>new.version then raise exception 'mock review requires latest version' using errcode='23514'; end if;
 if author_id is not null and author_id=new.reviewer_id then raise exception 'mock author cannot review own version' using errcode='42501'; end if;
 perform 1 from app_private.user_roles where user_id=new.reviewer_id and role in ('editor','admin') and revoked_at is null for share;
 if not found then raise exception 'unauthorized mock reviewer' using errcode='42501'; end if;
 if exists(select from app_private.full_mock_subject_reviews where subject_id=new.subject_id and version=new.version and decision='rejected')
 then raise exception 'rejected mock version requires correction' using errcode='23514'; end if;
 if new.stage='pedagogical' and not exists(select from app_private.full_mock_subject_reviews where subject_id=new.subject_id and version=new.version and stage='source' and decision='approved')
 then raise exception 'mock source review must be approved first' using errcode='23514'; end if;
 new.recorded_at=clock_timestamp();
 return new;
end $$;
create trigger guard_full_mock_review_insert before insert on app_private.full_mock_subject_reviews
for each row execute function app_private.guard_full_mock_review_insert();
create function app_private.guard_full_mock_review_immutable() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
begin
 raise exception 'mock reviews are immutable' using errcode='23514';
end $$;
create trigger guard_full_mock_review_immutable before update or delete on app_private.full_mock_subject_reviews
for each row execute function app_private.guard_full_mock_review_immutable();
revoke all on function app_private.lock_full_mock_subject(text),app_private.guard_full_mock_draft_insert(),app_private.guard_full_mock_review_insert(),app_private.guard_full_mock_review_immutable() from public;
