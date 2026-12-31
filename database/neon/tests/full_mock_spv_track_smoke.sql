-- Disposable synthetic CI only. No human decisions or original subjects are created in preview.
begin;
insert into auth."user"(id,email) values
 ('3b000000-0000-4000-8000-000000000001','mock-spv-author@example.test'),
 ('3b000000-0000-4000-8000-000000000002','mock-spv-editor@example.test'),
 ('3b000000-0000-4000-8000-000000000003','mock-spv-expert@example.test'),
 ('3b000000-0000-4000-8000-000000000004','mock-spv-admin@example.test'),
 ('3b000000-0000-4000-8000-000000000005','mock-spv-candidate@example.test');
insert into app_private.user_roles(user_id,role) values
 ('3b000000-0000-4000-8000-000000000001','editor'),
 ('3b000000-0000-4000-8000-000000000001','expert_validator'),
 ('3b000000-0000-4000-8000-000000000002','editor'),
 ('3b000000-0000-4000-8000-000000000003','expert_validator'),
 ('3b000000-0000-4000-8000-000000000004','admin');
insert into app_private.candidate_profiles(id,display_name) values ('3b000000-0000-4000-8000-000000000005','Fixture SPV');
insert into app_private.candidate_preparations(candidate_id,track,target_exam_date,weekly_availability,weekly_target_minutes)
values('3b000000-0000-4000-8000-000000000005','external-spv','2027-06-20','[{"weekday":1,"minutes":120}]',120);
do $$
declare
 author uuid:='3b000000-0000-4000-8000-000000000001';
 editor uuid:='3b000000-0000-4000-8000-000000000002';
 expert uuid:='3b000000-0000-4000-8000-000000000003';
 admin uuid:='3b000000-0000-4000-8000-000000000004';
 spv uuid:='3b000000-0000-4000-8000-000000000005';
 classic uuid:='11000000-0000-4000-8000-000000000001';
 prep uuid; classic_prep uuid; sid uuid:=gen_random_uuid(); subject text:='full-mock-spv-ci'; cls text:='full-mock-classic-ci';
 content jsonb; opts jsonb:='[{"id":"A","text":"Fixture A"},{"id":"B","text":"Fixture B"},{"id":"C","text":"Fixture C"},{"id":"D","text":"Fixture D"}]';
 reading jsonb; specialty jsonb; correction jsonb;
begin
 select id into prep from app_private.candidate_preparations where candidate_id=spv and status='active' and track='external-spv';
 select id into classic_prep from app_private.candidate_preparations where candidate_id=classic and status='active' and track='external-classic';
 reading:=jsonb_build_object('id','text-document-qcm','durationMinutes',60,'questions',jsonb_build_array(jsonb_build_object('id','R01','prompt','Fixture lecture','options',opts,'correctOptionIds','["A"]'::jsonb,'explanation','Fixture correction')));
 specialty:=jsonb_build_object('id','spv-competencies-qcm','durationMinutes',60,'questions',jsonb_build_array(jsonb_build_object('id','S01','prompt','Fixture SPV','options',opts,'correctOptionIds','["A","C"]'::jsonb,'explanation','Fixture correction')));
 content:=jsonb_build_object('id',subject,'version',1,'track','external-spv','status','draft','title','Fixture SPV','parts',jsonb_build_array(reading,specialty));
 insert into app_private.full_mock_subject_drafts(subject_id,version,track,content,authored_by) values(subject,1,'external-spv',content,author);
 begin
  insert into app_private.full_mock_subject_drafts(subject_id,version,track,content,authored_by) values(subject,2,'external-classic',content||'{"track":"external-classic","version":2,"title":"Fixture track change"}',author);
  raise exception 'subject changed track';
 exception when check_violation then null;end;
 begin
  insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(subject,1,'expert','approved',expert);
  raise exception 'expert before source/pedagogy';
 exception when check_violation then null;end;
 begin
  insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(subject,1,'source','approved',expert);
  raise exception 'expert alone approved source';
 exception when insufficient_privilege then null;end;
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(subject,1,'source','approved',editor);
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(subject,1,'pedagogical','approved',editor);
 begin
  insert into app_private.full_mock_subject_publications(subject_id,version,track,published_by) values(subject,1,'external-spv',admin);
  raise exception 'SPV published with two reviews';
 exception when check_violation then null;end;
 begin
  insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(subject,1,'expert','approved',admin);
  raise exception 'admin alone approved expert';
 exception when insufficient_privilege then null;end;
 begin
  insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(subject,1,'expert','approved',author);
  raise exception 'expert author self approval';
 exception when insufficient_privilege then null;end;
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(subject,1,'expert','approved',expert);
 insert into app_private.full_mock_subject_publications(subject_id,version,track,published_by) values(subject,1,'external-spv',admin);
 begin
  insert into app_private.candidate_full_mock_sessions(id,candidate_id,preparation_id,track_id,subject_id,version,subject_title,part_id,part_snapshot) values(sid,classic,classic_prep,'external-classic',subject,1,'Fixture SPV','spv-competencies-qcm',specialty);
  raise exception 'classic starts SPV';
 exception when check_violation or foreign_key_violation then null;end;
 begin
  insert into app_private.candidate_full_mock_sessions(id,candidate_id,preparation_id,track_id,subject_id,version,subject_title,part_id,part_snapshot) values(sid,spv,prep,'external-spv',subject,1,'Fixture SPV','maths-qcm',specialty);
  raise exception 'SPV maths part accepted';
 exception when check_violation then null;end;
 insert into app_private.candidate_full_mock_sessions(id,candidate_id,preparation_id,track_id,subject_id,version,subject_title,part_id,part_snapshot,started_at) values(sid,spv,prep,'external-spv',subject,1,'Fixture SPV','spv-competencies-qcm',specialty,statement_timestamp()-interval '10 seconds');
 update app_private.candidate_full_mock_sessions set answers='{"S01":["A","C"]}' where id=sid;
 correction:=jsonb_build_object('gradingVersion','exact-set-v1','points',1,'total',1,'percentage',100,'items',jsonb_build_array(jsonb_build_object('id','S01','prompt','Fixture SPV','options',opts,'selectedOptionIds','["A","C"]'::jsonb,'correctOptionIds','["A","C"]'::jsonb,'points',1,'explanation','Fixture correction')));
 update app_private.candidate_full_mock_sessions set status='submitted',finished_at=statement_timestamp(),result_snapshot=correction where id=sid;
 if not exists(select from app_private.candidate_full_mock_sessions where id=sid and track_id='external-spv' and result_snapshot=correction) then raise exception 'SPV correction missing';end if;
 -- Classic is still a two-stage model, no expert stage accepted.
 insert into app_private.full_mock_subject_drafts(subject_id,version,track,content,authored_by) values(cls,1,'external-classic',jsonb_build_object('id',cls,'version',1,'track','external-classic','status','draft','parts','[]'::jsonb),author);
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(cls,1,'source','approved',editor);
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(cls,1,'pedagogical','approved',editor);
 begin
  insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(cls,1,'expert','approved',expert);
  raise exception 'expert stage accepted for classic';
 exception when check_violation then null;end;
 insert into app_private.full_mock_subject_publications(subject_id,version,track,published_by) values(cls,1,'external-classic',admin);
end $$;
rollback;
