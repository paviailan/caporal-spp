\set ON_ERROR_STOP on
-- Fixture only in disposable CI. Previous smoke published v1.
do $$
declare
 v1 uuid:='26000000-0000-4000-8000-000000000001';
 v2 uuid:='26000000-0000-4000-8000-000000000002';
 v3 uuid:='26000000-0000-4000-8000-000000000003';
 editor uuid:='25000000-0000-4000-8000-000000000002';
 admin uuid:='25000000-0000-4000-8000-000000000003';
 candidate uuid:='25000000-0000-4000-8000-000000000004';
 payload jsonb:='{"objectiveIds":["LESSON-OBJ"],"summary":"fixture correction"}';
begin
 begin
  insert into app_private.lesson_versions(track_id,domain_id,chapter_id,version,content,created_by,base_version_id)
    values('external-classic','lesson-smoke','LESSON-SMOKE',2,payload,candidate,v1);
  raise exception 'expected candidate author rejection';
 exception when raise_exception then
  if sqlerrm<>'Forbidden lesson author' then raise; end if;
 end;
 insert into app_private.lesson_versions(id,track_id,domain_id,chapter_id,version,content,created_by,base_version_id)
   values(v2,'external-classic','lesson-smoke','LESSON-SMOKE',2,payload,editor,v1);
 if not exists(select 1 from app_private.lesson_versions where id=v1 and status='published') then raise exception 'old published version hidden';end if;
 if exists(select 1 from app_private.lesson_reviews where lesson_version_id=v2) then raise exception 'reviews copied';end if;
 begin
  insert into app_private.lesson_versions(track_id,domain_id,chapter_id,version,content,created_by,base_version_id)
    values('external-classic','lesson-smoke','LESSON-SMOKE',3,payload,editor,v1);
  raise exception 'expected stale base rejection';
 exception when raise_exception then
  if sqlerrm<>'Stale lesson base version' then raise; end if;
 end;
 begin
  insert into app_private.lesson_reviews(lesson_version_id,stage,decision,reviewer_id) values(v2,'source','approved',editor);
  raise exception 'expected self review rejection';
 exception when raise_exception then
  if sqlerrm<>'Invalid lesson review' then raise; end if;
 end;
 begin
  update app_private.lesson_versions set base_version_id=null where id=v2;
  raise exception 'expected immutable base';
 exception when raise_exception then
  if sqlerrm<>'Lesson base is immutable' then raise; end if;
 end;
 begin
  update app_private.lesson_versions set status='published',published_by=editor,published_at=now() where id=v2;
  raise exception 'expected self publication rejection';
 exception when raise_exception then
  if sqlerrm<>'Forbidden lesson publisher' then raise; end if;
 end;
 if not exists(select 1 from app_private.lesson_versions where id=v2 and status='draft' and base_version_id=v1) then raise exception 'new version missing';end if;
 begin
  insert into app_private.lesson_versions(track_id,domain_id,chapter_id,version,content,base_version_id)
    values('external-classic','lesson-smoke','LESSON-SMOKE',3,payload,v2);
  raise exception 'expected anonymous correction rejection';
 exception when raise_exception then
  if sqlerrm<>'New lesson revisions require an author' then raise; end if;
 end;
 insert into app_private.lesson_versions(id,track_id,domain_id,chapter_id,version,content,created_by,base_version_id)
   values(v3,'external-classic','lesson-smoke','LESSON-SMOKE',3,payload,admin,v2);
 begin
  insert into app_private.lesson_reviews(lesson_version_id,stage,decision,reviewer_id) values(v2,'source','approved',admin);
  raise exception 'expected old draft review rejection';
 exception when raise_exception then
  if sqlerrm<>'Only the latest lesson version can be reviewed' then raise; end if;
 end;
 begin
  update app_private.lesson_versions set status='published',published_by=admin,published_at=now() where id=v2;
  raise exception 'expected old draft publication rejection';
 exception when raise_exception then
  if sqlerrm<>'Only the latest lesson version can be published' then raise; end if;
 end;
 if not exists(select 1 from app_private.lesson_versions where id=v1 and status='published') then raise exception 'published version unexpectedly hidden'; end if;
end $$;
