\set ON_ERROR_STOP on
-- Disposable CI fixture only. No human approvals are impersonated in Preview.
insert into auth."user"(id,email) values
 ('25000000-0000-4000-8000-000000000001','lesson-author@example.test'),
 ('25000000-0000-4000-8000-000000000002','lesson-editor@example.test'),
 ('25000000-0000-4000-8000-000000000003','lesson-admin@example.test'),
 ('25000000-0000-4000-8000-000000000004','lesson-candidate@example.test');
insert into app_private.user_roles(user_id,role) values
 ('25000000-0000-4000-8000-000000000001','editor'),
 ('25000000-0000-4000-8000-000000000002','editor'),
 ('25000000-0000-4000-8000-000000000003','admin');
insert into app_private.pedagogical_domains(track_id,id,label) values ('external-classic','lesson-smoke','Lesson smoke');
insert into app_private.pedagogical_chapters(track_id,domain_id,id,label) values ('external-classic','lesson-smoke','LESSON-SMOKE','Lesson smoke');
insert into app_private.learning_objectives(track_id,domain_id,chapter_id,id,label) values ('external-classic','lesson-smoke','LESSON-SMOKE','LESSON-OBJ','Objective');
do $$
declare
 v uuid:='26000000-0000-4000-8000-000000000001';
 author uuid:='25000000-0000-4000-8000-000000000001';
 editor uuid:='25000000-0000-4000-8000-000000000002';
 admin uuid:='25000000-0000-4000-8000-000000000003';
 candidate uuid:='25000000-0000-4000-8000-000000000004';
 payload jsonb:='{"objectiveIds":["LESSON-OBJ"]}';
begin
 insert into app_private.lesson_versions(id,track_id,domain_id,chapter_id,version,content,created_by) values (v,'external-classic','lesson-smoke','LESSON-SMOKE',1,payload,author);
 begin
  update app_private.lesson_versions set status='published',published_by=admin,published_at=now() where id=v;
  raise exception 'expected missing review rejection';
 exception when raise_exception then
  if sqlerrm<>'Required lesson reviews missing' then raise; end if;
 end;
 begin
  insert into app_private.lesson_reviews(lesson_version_id,stage,decision,reviewer_id) values(v,'source','approved',candidate);
  raise exception 'expected role rejection';
 exception when raise_exception then
  if sqlerrm<>'Forbidden lesson reviewer' then raise; end if;
 end;
 begin
  insert into app_private.lesson_reviews(lesson_version_id,stage,decision,reviewer_id) values(v,'source','approved',author);
  raise exception 'expected self review rejection';
 exception when raise_exception then
  if sqlerrm<>'Invalid lesson review' then raise; end if;
 end;
 insert into app_private.lesson_reviews(lesson_version_id,stage,decision,reviewer_id) values(v,'source','approved',editor),(v,'pedagogical','approved',editor);
 update app_private.lesson_versions set status='published',published_by=admin,published_at=now() where id=v;
 if not exists(select 1 from app_private.lesson_versions where id=v and status='published') then raise exception 'publication fixture failed';end if;
 begin
  update app_private.lesson_versions set content='{}' where id=v;
  raise exception 'expected immutable version';
 exception when raise_exception then
  if sqlerrm<>'Lesson versions are immutable' then raise; end if;
 end;
end $$;
