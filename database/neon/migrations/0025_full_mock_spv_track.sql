-- Expand track and stage CHECKs, preserving existing identities and the composite candidate scope.
alter table app_private.full_mock_subject_drafts
 drop constraint full_mock_subject_drafts_track_check,
 add constraint full_mock_subject_drafts_track_check check(track in ('external-classic','external-spv'));
alter table app_private.full_mock_subject_publications
 drop constraint full_mock_subject_publications_track_check,
 add constraint full_mock_subject_publications_track_check check(track in ('external-classic','external-spv'));
alter table app_private.full_mock_subject_reviews
 drop constraint full_mock_subject_reviews_stage_check,
 add constraint full_mock_subject_reviews_stage_check check(stage in ('source','pedagogical','expert'));
alter table app_private.candidate_full_mock_sessions
 drop constraint candidate_full_mock_sessions_track_id_check,
 drop constraint candidate_full_mock_sessions_part_id_check,
 add constraint candidate_full_mock_sessions_track_part_check check(
  (track_id='external-classic' and part_id in ('text-document-qcm','maths-qcm'))
  or (track_id='external-spv' and part_id in ('text-document-qcm','spv-competencies-qcm'))
 );

create or replace function app_private.guard_full_mock_draft_insert() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare previous integer; previous_content jsonb; previous_track text;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||new.subject_id,0));
 select version,content,track into previous,previous_content,previous_track from app_private.full_mock_subject_drafts where subject_id=new.subject_id order by version desc limit 1 for share;
 if new.version<>coalesce(previous,0)+1 then raise exception 'mock version must follow latest' using errcode='23514'; end if;
 if previous_track is not null and previous_track<>new.track then raise exception 'mock subject track is immutable' using errcode='23514'; end if;
 if previous_content is not null and (new.content-'version'-'authoredAt')=(previous_content-'version'-'authoredAt') then raise exception 'mock revision has no changed content' using errcode='23514'; end if;
 if new.authored_by is not null then
  perform 1 from app_private.user_roles where user_id=new.authored_by and role in ('editor','admin') and revoked_at is null for share;
  if not found then raise exception 'unauthorized mock author' using errcode='42501'; end if;
 end if;
 return new;
end $$;
create or replace function app_private.guard_full_mock_review_insert() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare current_version integer; author_id uuid; current_track text;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||new.subject_id,0));
 select version,authored_by,track into current_version,author_id,current_track from app_private.full_mock_subject_drafts
   where subject_id=new.subject_id order by version desc limit 1 for share;
 if not found or current_version<>new.version then raise exception 'mock review requires latest version' using errcode='23514'; end if;
 if author_id is not null and author_id=new.reviewer_id then raise exception 'mock author cannot review own version' using errcode='42501'; end if;
 if new.stage='expert' then
  if current_track<>'external-spv' then raise exception 'expert stage only for SPV subjects' using errcode='23514'; end if;
  perform 1 from app_private.user_roles where user_id=new.reviewer_id and role='expert_validator' and revoked_at is null for share;
  if not found then raise exception 'qualified mock expert role required' using errcode='42501'; end if;
 else
  perform 1 from app_private.user_roles where user_id=new.reviewer_id and role in ('editor','admin') and revoked_at is null for share;
  if not found then raise exception 'unauthorized mock reviewer' using errcode='42501'; end if;
 end if;
 if exists(select from app_private.full_mock_subject_reviews where subject_id=new.subject_id and version=new.version and decision='rejected')
 then raise exception 'rejected mock version requires correction' using errcode='23514'; end if;
 if new.stage='pedagogical' and not exists(select from app_private.full_mock_subject_reviews where subject_id=new.subject_id and version=new.version and stage='source' and decision='approved')
 then raise exception 'mock source review must be approved first' using errcode='23514'; end if;
 if new.stage='expert' and (select count(*) from app_private.full_mock_subject_reviews where subject_id=new.subject_id and version=new.version and stage in ('source','pedagogical') and decision='approved')<>2
 then raise exception 'source and pedagogical approvals required before expert review' using errcode='23514'; end if;
 new.recorded_at=clock_timestamp();
 return new;
end $$;
create or replace function app_private.guard_full_mock_publication() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare current_version integer; author_id uuid; current_track text;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||new.subject_id,0));
 select version,authored_by,track into current_version,author_id,current_track from app_private.full_mock_subject_drafts
  where subject_id=new.subject_id order by version desc limit 1 for share;
 if not found or current_version<>new.version or current_track<>new.track then raise exception 'mock publication requires latest version' using errcode='23514'; end if;
 if author_id is not null and author_id=new.published_by then raise exception 'mock author cannot publish own version' using errcode='42501'; end if;
 perform 1 from app_private.user_roles where user_id=new.published_by and role='admin' and revoked_at is null for share;
 if not found then raise exception 'unauthorized mock publisher' using errcode='42501'; end if;
 if (select count(*) from app_private.full_mock_subject_reviews where subject_id=new.subject_id and version=new.version and decision='approved' and (stage in ('source','pedagogical') or (current_track='external-spv' and stage='expert')))<>(case when current_track='external-spv' then 3 else 2 end)
 or exists(select from app_private.full_mock_subject_reviews where subject_id=new.subject_id and version=new.version and decision='rejected')
 then raise exception 'all required approved reviews required' using errcode='23514'; end if;
 new.published_at=clock_timestamp();
 return new;
end $$;
