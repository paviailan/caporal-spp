-- Disposable CI only. No subject, reviewer or publication is seeded in Preview.
begin;
insert into auth."user"(id,email) values
 ('29000000-0000-4000-8000-000000000001','full-mock-author@example.test'),
 ('29000000-0000-4000-8000-000000000002','full-mock-reviewer@example.test'),
 ('29000000-0000-4000-8000-000000000003','full-mock-publisher@example.test');
insert into app_private.user_roles(user_id,role) values
 ('29000000-0000-4000-8000-000000000001','admin'),
 ('29000000-0000-4000-8000-000000000002','editor'),
 ('29000000-0000-4000-8000-000000000003','admin');
do $$
declare
 author uuid:='29000000-0000-4000-8000-000000000001';
 editor uuid:='29000000-0000-4000-8000-000000000002';
 admin uuid:='29000000-0000-4000-8000-000000000003';
 candidate uuid:='11000000-0000-4000-8000-000000000001';
 other_candidate uuid:='11000000-0000-4000-8000-000000000002';
 prep uuid; sid uuid:=gen_random_uuid(); sid2 uuid:=gen_random_uuid();
 subject text:='full-mock-ci-fixture'; content jsonb; opts jsonb:='[{"id":"A","text":"Fixture A"},{"id":"B","text":"Fixture B"},{"id":"C","text":"Fixture C"},{"id":"D","text":"Fixture D"}]';
 reading jsonb; maths jsonb; correction jsonb; zero_correction jsonb; start_time timestamptz;
begin
 select id into prep from app_private.candidate_preparations where candidate_id=candidate and status='active' and track='external-classic';
 if prep is null then raise exception 'missing classic prep';end if;
 reading:=jsonb_build_object('id','text-document-qcm','durationMinutes',60,'questions',jsonb_build_array(jsonb_build_object('id','R01','prompt','Fixture lecture','options',opts,'correctOptionIds','["A","C"]'::jsonb,'explanation','Fixture correction')));
 maths:=jsonb_build_object('id','maths-qcm','durationMinutes',60,'questions',jsonb_build_array(jsonb_build_object('id','M01','prompt','Fixture maths','options',opts,'correctOptionIds','["B"]'::jsonb,'explanation','Fixture correction')));
 content:=jsonb_build_object('id',subject,'version',1,'track','external-classic','status','draft','title','Fixture sujet','parts',jsonb_build_array(reading,maths));
 insert into app_private.full_mock_subject_drafts(subject_id,version,track,content,authored_by) values(subject,1,'external-classic',content,author);
 begin
  insert into app_private.full_mock_subject_publications(subject_id,version,track,published_by) values(subject,1,'external-classic',admin);
  raise exception 'publication without reviews accepted';
 exception when check_violation then null;end;
 begin
  insert into app_private.candidate_full_mock_sessions(id,candidate_id,preparation_id,track_id,subject_id,version,subject_title,part_id,part_snapshot) values(sid,candidate,prep,'external-classic',subject,1,'Fixture sujet','text-document-qcm',reading);
  raise exception 'draft start accepted';
 exception when check_violation then null;end;
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(subject,1,'source','approved',editor);
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(subject,1,'pedagogical','approved',editor);
 begin
  insert into app_private.full_mock_subject_publications(subject_id,version,track,published_by) values(subject,1,'external-classic',author);
  raise exception 'author publication accepted';
 exception when insufficient_privilege then null;end;
 begin
  insert into app_private.full_mock_subject_publications(subject_id,version,track,published_by) values(subject,1,'external-classic',editor);
  raise exception 'editor publication accepted';
 exception when insufficient_privilege then null;end;
 insert into app_private.full_mock_subject_publications(subject_id,version,track,published_by) values(subject,1,'external-classic',admin);
 begin
  insert into app_private.candidate_full_mock_sessions(id,candidate_id,preparation_id,track_id,subject_id,version,subject_title,part_id,part_snapshot) values(sid,other_candidate,prep,'external-classic',subject,1,'Fixture sujet','text-document-qcm',reading);
  raise exception 'cross candidate accepted';
 exception when check_violation or foreign_key_violation then null;end;
 begin
  insert into app_private.candidate_full_mock_sessions(id,candidate_id,preparation_id,track_id,subject_id,version,subject_title,part_id,part_snapshot) values(sid,candidate,prep,'external-classic',subject,1,'Fixture sujet','text-document-qcm',maths);
  raise exception 'substituted snapshot accepted';
 exception when check_violation then null;end;
 start_time:=statement_timestamp()-interval '10 seconds';
 insert into app_private.candidate_full_mock_sessions(id,candidate_id,preparation_id,track_id,subject_id,version,subject_title,part_id,part_snapshot,started_at) values(sid,candidate,prep,'external-classic',subject,1,'Fixture sujet','text-document-qcm',reading,start_time);
 begin
  insert into app_private.candidate_full_mock_sessions(id,candidate_id,preparation_id,track_id,subject_id,version,subject_title,part_id,part_snapshot) values(sid2,candidate,prep,'external-classic',subject,1,'Fixture sujet','maths-qcm',maths);
  raise exception 'parallel active accepted';
 exception when unique_violation then null;end;
 begin
  update app_private.candidate_full_mock_sessions set answers='{"M01":["B"]}' where id=sid;
  raise exception 'foreign question accepted';
 exception when check_violation then null;end;
 begin
  update app_private.candidate_full_mock_sessions set answers='{"R01":["A","A"]}' where id=sid;
  raise exception 'duplicate options accepted';
 exception when check_violation then null;end;
 update app_private.candidate_full_mock_sessions set answers='{"R01":["A"]}' where id=sid;
 update app_private.candidate_full_mock_sessions set answers='{"R01":["C","A"]}' where id=sid;
 correction:=jsonb_build_object('gradingVersion','exact-set-v1','points',1,'total',1,'percentage',100,'items',jsonb_build_array(jsonb_build_object('id','R01','prompt','Fixture lecture','options',opts,'selectedOptionIds','["A","C"]'::jsonb,'correctOptionIds','["A","C"]'::jsonb,'points',1,'explanation','Fixture correction')));
 begin
  update app_private.candidate_full_mock_sessions set status='submitted',finished_at=statement_timestamp(),result_snapshot=correction||'{"points":0}' where id=sid;
  raise exception 'wrong score accepted';
 exception when check_violation then null;end;
 update app_private.candidate_full_mock_sessions set status='submitted',finished_at=statement_timestamp(),result_snapshot=correction where id=sid;
 begin
  update app_private.candidate_full_mock_sessions set answers='{}' where id=sid;
  raise exception 'closed answers changed';
 exception when check_violation then null;end;
 start_time:=statement_timestamp()-interval '61 minutes';
 insert into app_private.candidate_full_mock_sessions(id,candidate_id,preparation_id,track_id,subject_id,version,subject_title,part_id,part_snapshot,started_at) values(sid2,candidate,prep,'external-classic',subject,1,'Fixture sujet','maths-qcm',maths,start_time);
 begin
  update app_private.candidate_full_mock_sessions set answers='{"M01":["B"]}' where id=sid2;
  raise exception 'late answer accepted';
 exception when check_violation then null;end;
 zero_correction:=jsonb_build_object('gradingVersion','exact-set-v1','points',0,'total',1,'percentage',0,'items',jsonb_build_array(jsonb_build_object('id','M01','prompt','Fixture maths','options',opts,'selectedOptionIds','[]'::jsonb,'correctOptionIds','["B"]'::jsonb,'points',0,'explanation','Fixture correction')));
 begin
  update app_private.candidate_full_mock_sessions set status='expired',finished_at=start_time+interval '59 minutes',result_snapshot=zero_correction where id=sid2;
  raise exception 'inexact expiry accepted';
 exception when check_violation then null;end;
 update app_private.candidate_full_mock_sessions set status='expired',finished_at=start_time+interval '60 minutes',result_snapshot=zero_correction where id=sid2;
 if (select count(*) from app_private.candidate_full_mock_sessions where subject_id=subject and status in ('submitted','expired'))<>2 then raise exception 'two independent histories missing';end if;
 if not exists(select from app_private.candidate_full_mock_sessions where id=sid2 and extract(epoch from finished_at-started_at)=3600) then raise exception 'expiry not exact';end if;
end $$;
rollback;
