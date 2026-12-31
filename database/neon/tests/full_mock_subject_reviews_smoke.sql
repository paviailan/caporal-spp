-- Disposable CI only, all fictitious content and actors.
begin;
insert into auth."user"(id,email) values
 ('28000000-0000-4000-8000-000000000001','mock-author@example.test'),
 ('28000000-0000-4000-8000-000000000002','mock-editor@example.test'),
 ('28000000-0000-4000-8000-000000000003','mock-admin@example.test'),
 ('28000000-0000-4000-8000-000000000004','mock-candidate@example.test'),
 ('28000000-0000-4000-8000-000000000005','mock-expert@example.test');
insert into app_private.user_roles(user_id,role) values
 ('28000000-0000-4000-8000-000000000001','editor'),
 ('28000000-0000-4000-8000-000000000002','editor'),
 ('28000000-0000-4000-8000-000000000003','admin'),
 ('28000000-0000-4000-8000-000000000005','expert_validator');
do $$
declare
 author uuid:='28000000-0000-4000-8000-000000000001';
 editor uuid:='28000000-0000-4000-8000-000000000002';
 admin uuid:='28000000-0000-4000-8000-000000000003';
 candidate uuid:='28000000-0000-4000-8000-000000000004';
 expert uuid:='28000000-0000-4000-8000-000000000005';
 sid text:='mock-review-smoke';
begin
 insert into app_private.full_mock_subject_drafts(subject_id,version,track,content,authored_by)
 values(sid,1,'external-classic',jsonb_build_object('id',sid,'version',1,'track','external-classic','status','draft','parts','[]'::jsonb),author);
 begin
  insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(sid,1,'source','approved',candidate);
  raise exception 'candidate accepted';
 exception when insufficient_privilege then null; end;
 begin
  insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(sid,1,'source','approved',expert);
  raise exception 'read-only expert accepted';
 exception when insufficient_privilege then null; end;
 begin
  insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(sid,1,'source','approved',author);
  raise exception 'self-review accepted';
 exception when insufficient_privilege then null; end;
 begin
  insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(sid,1,'pedagogical','approved',editor);
  raise exception 'pedagogy before source';
 exception when check_violation then null; end;
 begin
  insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id,comment) values(sid,1,'source','rejected',editor,'   ');
  raise exception 'blank rejection accepted';
 exception when check_violation then null; end;
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id,comment) values(sid,1,'source','approved',editor,'Fixture source');
 begin
  insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(sid,1,'source','approved',admin);
  raise exception 'repeat review accepted';
 exception when unique_violation then null; end;
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id,comment) values(sid,1,'pedagogical','rejected',admin,'Fixture correction');
 begin
  insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(sid,1,'pedagogical','approved',editor);
  raise exception 'rejected version overwritten';
 exception when check_violation then null; end;
 begin
  update app_private.full_mock_subject_reviews set decision='approved' where subject_id=sid;
  raise exception 'review update accepted';
 exception when check_violation then null; end;
 begin
  delete from app_private.full_mock_subject_reviews where subject_id=sid;
  raise exception 'review delete accepted';
 exception when check_violation then null; end;
 begin
  insert into app_private.full_mock_subject_drafts(subject_id,version,track,content,authored_by)
  values(sid,3,'external-classic',jsonb_build_object('id',sid,'version',3,'track','external-classic','status','draft','parts','[]'::jsonb),author);
  raise exception 'skipped version accepted';
 exception when check_violation then null; end;
 begin
  insert into app_private.full_mock_subject_drafts(subject_id,version,track,content,authored_by)
  values(sid,2,'external-classic',jsonb_build_object('id',sid,'version',2,'track','external-classic','status','draft','parts','[]'::jsonb),author);
  raise exception 'identical revision accepted';
 exception when check_violation then null; end;
 insert into app_private.full_mock_subject_drafts(subject_id,version,track,content,authored_by)
 values(sid,2,'external-classic',jsonb_build_object('id',sid,'version',2,'track','external-classic','status','draft','parts','[]'::jsonb,'title','fixture correction'),author);
 if exists(select from app_private.full_mock_subject_reviews where subject_id=sid and version=2) then raise exception 'review carried over'; end if;
 begin
  insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(sid,1,'source','approved',admin);
  raise exception 'stale version accepted';
 exception when check_violation then null; end;
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(sid,2,'source','approved',editor);
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(sid,2,'pedagogical','approved',admin);
 if (select count(*) from app_private.full_mock_subject_reviews where subject_id=sid and version=2 and decision='approved')<>2 then raise exception 'review pair missing'; end if;
 if not exists(select from app_private.full_mock_subject_drafts where subject_id=sid and version=2 and content->>'status'='draft') then raise exception 'subject was published'; end if;
end $$;
rollback;
