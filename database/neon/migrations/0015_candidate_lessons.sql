-- Versioned lessons. The author/import never creates published content or reviews.
create table app_private.lesson_versions (
 id uuid primary key default gen_random_uuid(),
 track_id text not null,
 domain_id text not null,
 chapter_id text not null,
 version integer not null check (version>0),
 content jsonb not null check (jsonb_typeof(content)='object'),
 status text not null default 'draft' check (status in ('draft','published','archived')),
 created_by uuid references auth."user"(id) on delete restrict,
 created_at timestamptz not null default now(),
 published_by uuid references auth."user"(id) on delete restrict,
 published_at timestamptz,
 unique(track_id,domain_id,chapter_id,version),
 foreign key(track_id,domain_id,chapter_id) references app_private.pedagogical_chapters(track_id,domain_id,id),
 check ((status='draft' and published_by is null and published_at is null) or
   (status in ('published','archived') and published_by is not null and published_at is not null))
);
create unique index lesson_one_published_idx on app_private.lesson_versions(track_id,domain_id,chapter_id) where status='published';
create index lesson_scope_idx on app_private.lesson_versions(track_id,chapter_id,version desc);
create table app_private.lesson_reviews (
 id uuid primary key default gen_random_uuid(),
 lesson_version_id uuid not null references app_private.lesson_versions(id) on delete restrict,
 stage text not null check(stage in ('source','pedagogical','expert')),
 decision text not null check(decision in ('approved','rejected')),
 reviewer_id uuid not null references auth."user"(id) on delete restrict,
 comment text check(comment is null or char_length(comment)<=2000),
 reviewed_at timestamptz not null default clock_timestamp(),
 unique(lesson_version_id,stage),
 check(decision='approved' or nullif(btrim(comment),'') is not null)
);

-- Independently enforce review and publication requirements at storage level.
create function app_private.guard_lesson_review() returns trigger language plpgsql set search_path=pg_catalog,app_private as $$
declare v app_private.lesson_versions%rowtype;
begin
 if tg_op<>'INSERT' then raise exception 'Lesson reviews are immutable'; end if;
 select * into v from app_private.lesson_versions where id=new.lesson_version_id for update;
 if not found or v.status<>'draft' or v.created_by=new.reviewer_id then raise exception 'Invalid lesson review'; end if;
 if not exists(select 1 from app_private.user_roles where user_id=new.reviewer_id and revoked_at is null
   and (role='admin' or (new.stage='expert' and role='expert_validator') or (new.stage in ('source','pedagogical') and role='editor'))) then
   raise exception 'Forbidden lesson reviewer';
 end if;
 return new;
end $$;
create trigger guard_lesson_review before insert or update or delete on app_private.lesson_reviews for each row execute function app_private.guard_lesson_review();

create function app_private.guard_lesson_version() returns trigger language plpgsql set search_path=pg_catalog,app_private as $$
declare expert_required boolean;
begin
 if tg_op='INSERT' then
   if new.status<>'draft' then raise exception 'Lessons must begin as drafts'; end if;
   if jsonb_typeof(new.content->'objectiveIds') is distinct from 'array' or jsonb_array_length(new.content->'objectiveIds')=0 then
     raise exception 'Lesson objectives required';
   end if;
   if exists(select 1 from jsonb_array_elements_text(new.content->'objectiveIds') x(id)
     where not exists(select 1 from app_private.learning_objectives o where o.track_id=new.track_id and o.domain_id=new.domain_id and o.chapter_id=new.chapter_id and o.id=x.id)) then
     raise exception 'Invalid lesson objective scope';
   end if;
   return new;
 end if;
 if (new.id,new.track_id,new.domain_id,new.chapter_id,new.version,new.content,new.created_by,new.created_at)
  is distinct from (old.id,old.track_id,old.domain_id,old.chapter_id,old.version,old.content,old.created_by,old.created_at) then raise exception 'Lesson versions are immutable'; end if;
 if old.status='draft' and new.status='published' then
   if new.published_by is null or new.published_by=old.created_by or not exists(select 1 from app_private.user_roles where user_id=new.published_by and role='admin' and revoked_at is null) then raise exception 'Forbidden lesson publisher'; end if;
   select requires_expert_validation into expert_required from app_private.pedagogical_domains where track_id=new.track_id and id=new.domain_id;
   if exists(select 1 from app_private.lesson_reviews where lesson_version_id=new.id and decision='rejected')
    or not exists(select 1 from app_private.lesson_reviews where lesson_version_id=new.id and stage='source' and decision='approved')
    or not exists(select 1 from app_private.lesson_reviews where lesson_version_id=new.id and stage='pedagogical' and decision='approved')
    or (expert_required and not exists(select 1 from app_private.lesson_reviews where lesson_version_id=new.id and stage='expert' and decision='approved')) then raise exception 'Required lesson reviews missing'; end if;
   return new;
 elsif old.status='published' and new.status='archived' and (new.published_by,new.published_at) is not distinct from (old.published_by,old.published_at) then
   return new;
 else
   raise exception 'Invalid lesson lifecycle';
 end if;
end $$;
create trigger guard_lesson_version before insert or update on app_private.lesson_versions for each row execute function app_private.guard_lesson_version();
revoke all on table app_private.lesson_versions, app_private.lesson_reviews from public;
revoke all on function app_private.guard_lesson_version(),app_private.guard_lesson_review() from public;
