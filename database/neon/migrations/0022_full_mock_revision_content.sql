-- A correction must actually change immutable subject content.
create or replace function app_private.guard_full_mock_draft_insert() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare previous integer; previous_content jsonb;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||new.subject_id,0));
 select version,content into previous,previous_content from app_private.full_mock_subject_drafts where subject_id=new.subject_id order by version desc limit 1 for share;
 if new.version<>coalesce(previous,0)+1 then raise exception 'mock version must follow latest' using errcode='23514'; end if;
 if previous_content is not null and (new.content-'version'-'authoredAt')=(previous_content-'version'-'authoredAt') then raise exception 'mock revision has no changed content' using errcode='23514'; end if;
 if new.authored_by is not null then
  perform 1 from app_private.user_roles where user_id=new.authored_by and role in ('editor','admin') and revoked_at is null for share;
  if not found then raise exception 'unauthorized mock author' using errcode='42501'; end if;
 end if;
 return new;
end $$;
