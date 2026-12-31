-- The server runtime has table grants, not EXECUTE on the private helper.
-- Use the same built-in advisory lock directly without widening privileges.
create or replace function app_private.guard_full_mock_draft_insert() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare previous integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||new.subject_id,0));
 select max(version) into previous from app_private.full_mock_subject_drafts where subject_id=new.subject_id;
 if new.version<>coalesce(previous,0)+1 then raise exception 'mock version must follow latest' using errcode='23514'; end if;
 if new.authored_by is not null then
  perform 1 from app_private.user_roles where user_id=new.authored_by and role in ('editor','admin') and revoked_at is null for share;
  if not found then raise exception 'unauthorized mock author' using errcode='42501'; end if;
 end if;
 return new;
end $$;
create or replace function app_private.guard_full_mock_review_insert() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare current_version integer; author_id uuid;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||new.subject_id,0));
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
