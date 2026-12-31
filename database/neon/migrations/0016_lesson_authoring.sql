-- An editor-authored correction is a new immutable version linked to its base.
-- Existing system-imported version 1 rows remain unchanged.
alter table app_private.lesson_versions
 add column base_version_id uuid references app_private.lesson_versions(id) on delete restrict;

create function app_private.guard_lesson_authoring() returns trigger language plpgsql set search_path=pg_catalog,app_private as $$
declare latest app_private.lesson_versions%rowtype;
begin
 if tg_op='UPDATE' then
   if new.base_version_id is distinct from old.base_version_id then raise exception 'Lesson base is immutable'; end if;
   if old.status='draft' and new.status='published' and exists(
     select 1 from app_private.lesson_versions v where v.track_id=old.track_id and v.domain_id=old.domain_id and v.chapter_id=old.chapter_id and v.version>old.version
   ) then raise exception 'Only the latest lesson version can be published'; end if;
   return new;
 end if;
 if new.created_by is null then
   -- System seed only: no anonymous corrections or anonymous lineage.
   if new.version<>1 or new.base_version_id is not null then raise exception 'New lesson revisions require an author'; end if;
   return new;
 end if;
 perform 1 from app_private.user_roles where user_id=new.created_by and role in ('editor','admin') and revoked_at is null for share;
 if not found then raise exception 'Forbidden lesson author'; end if;
 perform 1 from app_private.pedagogical_chapters where track_id=new.track_id and domain_id=new.domain_id and id=new.chapter_id for update;
 if not found then raise exception 'Unknown lesson chapter'; end if;
 select * into latest from app_private.lesson_versions where track_id=new.track_id and domain_id=new.domain_id and chapter_id=new.chapter_id order by version desc limit 1;
 if found then
   if new.base_version_id is distinct from latest.id or new.version<>latest.version+1 then raise exception 'Stale lesson base version'; end if;
 elsif new.base_version_id is not null or new.version<>1 then
   raise exception 'Invalid first lesson version';
 end if;
 return new;
end $$;
create trigger guard_lesson_authoring before insert or update on app_private.lesson_versions for each row execute function app_private.guard_lesson_authoring();

create function app_private.guard_current_lesson_review() returns trigger language plpgsql set search_path=pg_catalog,app_private as $$
begin
 if exists(select 1 from app_private.lesson_versions base join app_private.lesson_versions newer
    on newer.track_id=base.track_id and newer.domain_id=base.domain_id and newer.chapter_id=base.chapter_id and newer.version>base.version
    where base.id=new.lesson_version_id) then raise exception 'Only the latest lesson version can be reviewed'; end if;
 return new;
end $$;
create trigger guard_current_lesson_review before insert on app_private.lesson_reviews for each row execute function app_private.guard_current_lesson_review();
revoke all on function app_private.guard_lesson_authoring(),app_private.guard_current_lesson_review() from public;
