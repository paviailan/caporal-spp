-- All fictitious, disposable CI, never run in preview.
begin;
insert into auth."user"(id,email) values
 ('2a000000-0000-4000-8000-000000000001','mock-withdraw-author@example.test'),
 ('2a000000-0000-4000-8000-000000000002','mock-withdraw-reviewer@example.test'),
 ('2a000000-0000-4000-8000-000000000003','mock-withdraw-admin@example.test');
insert into app_private.user_roles(user_id,role) values
 ('2a000000-0000-4000-8000-000000000001','editor'),
 ('2a000000-0000-4000-8000-000000000002','editor'),
 ('2a000000-0000-4000-8000-000000000003','admin');
do $$
declare
 author uuid:='2a000000-0000-4000-8000-000000000001';
 editor uuid:='2a000000-0000-4000-8000-000000000002';
 admin uuid:='2a000000-0000-4000-8000-000000000003';
 candidate uuid:='11000000-0000-4000-8000-000000000001';
 prep uuid; sid uuid:=gen_random_uuid(); subject text:='full-mock-withdraw-ci'; content jsonb; opts jsonb:='[{"id":"A","text":"Fixture A"},{"id":"B","text":"Fixture B"},{"id":"C","text":"Fixture C"},{"id":"D","text":"Fixture D"}]';
 reading jsonb; correction jsonb;
begin
 select id into prep from app_private.candidate_preparations where candidate_id=candidate and status='active' and track='external-classic';
 reading:=jsonb_build_object('id','text-document-qcm','durationMinutes',60,'questions',jsonb_build_array(jsonb_build_object('id','R01','prompt','Fixture lecture','options',opts,'correctOptionIds','["A","C"]'::jsonb,'explanation','Fixture correction')));
 content:=jsonb_build_object('id',subject,'version',1,'track','external-classic','status','draft','title','Fixture sujet v1','parts',jsonb_build_array(reading));
 insert into app_private.full_mock_subject_drafts(subject_id,version,track,content,authored_by) values(subject,1,'external-classic',content,author);
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(subject,1,'source','approved',editor);
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(subject,1,'pedagogical','approved',editor);
 insert into app_private.full_mock_subject_publications(subject_id,version,track,published_by) values(subject,1,'external-classic',admin);
 content:=content||'{"version":2,"title":"Fixture sujet v2"}';
 insert into app_private.full_mock_subject_drafts(subject_id,version,track,content,authored_by) values(subject,2,'external-classic',content,author);
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(subject,2,'source','approved',editor);
 insert into app_private.full_mock_subject_reviews(subject_id,version,stage,decision,reviewer_id) values(subject,2,'pedagogical','approved',editor);
 insert into app_private.full_mock_subject_publications(subject_id,version,track,published_by) values(subject,2,'external-classic',admin);
 insert into app_private.candidate_full_mock_sessions(id,candidate_id,preparation_id,track_id,subject_id,version,subject_title,part_id,part_snapshot,started_at)
 values(sid,candidate,prep,'external-classic',subject,2,'Fixture sujet v2','text-document-qcm',reading,statement_timestamp()-interval '10 seconds');
 begin
  insert into app_private.full_mock_subject_withdrawals(subject_id,version,withdrawn_by,reason) values(subject,2,editor,'Fixture reason');
  raise exception 'editor withdrawal accepted';
 exception when insufficient_privilege then null;end;
 begin
  insert into app_private.full_mock_subject_withdrawals(subject_id,version,withdrawn_by,reason) values(subject,1,admin,'Fixture reason');
  raise exception 'stale withdrawal accepted';
 exception when check_violation then null;end;
 begin
  insert into app_private.full_mock_subject_withdrawals(subject_id,version,withdrawn_by,reason) values(subject,2,admin,' ');
  raise exception 'blank withdrawal accepted';
 exception when check_violation then null;end;
 insert into app_private.full_mock_subject_withdrawals(subject_id,version,withdrawn_by,reason) values(subject,2,admin,'Fixture correction');
 begin
  update app_private.full_mock_subject_withdrawals set reason='other' where subject_id=subject;
  raise exception 'withdrawal update accepted';
 exception when check_violation then null;end;
 update app_private.candidate_full_mock_sessions set answers='{"R01":["A","C"]}' where id=sid;
 correction:=jsonb_build_object('gradingVersion','exact-set-v1','points',1,'total',1,'percentage',100,'items',jsonb_build_array(jsonb_build_object('id','R01','prompt','Fixture lecture','options',opts,'selectedOptionIds','["A","C"]'::jsonb,'correctOptionIds','["A","C"]'::jsonb,'points',1,'explanation','Fixture correction')));
 update app_private.candidate_full_mock_sessions set status='submitted',finished_at=statement_timestamp(),result_snapshot=correction where id=sid;
 begin
  insert into app_private.candidate_full_mock_sessions(candidate_id,preparation_id,track_id,subject_id,version,subject_title,part_id,part_snapshot)
  values(candidate,prep,'external-classic',subject,2,'Fixture sujet v2','text-document-qcm',reading);
  raise exception 'withdrawn start accepted';
 exception when check_violation then null;end;
 begin
  insert into app_private.candidate_full_mock_sessions(candidate_id,preparation_id,track_id,subject_id,version,subject_title,part_id,part_snapshot)
  values(candidate,prep,'external-classic',subject,1,'Fixture sujet v1','text-document-qcm',reading);
  raise exception 'old version resurfaced';
 exception when check_violation then null;end;
 if exists(select from app_private.full_mock_subject_publications p where p.subject_id=subject
   and not exists(select from app_private.full_mock_subject_publications newer where newer.subject_id=p.subject_id and newer.version>p.version)
   and not exists(select from app_private.full_mock_subject_withdrawals w where w.subject_id=p.subject_id and w.version=p.version))
   then raise exception 'withdrawn subject remains listed';end if;
 if not exists(select from app_private.candidate_full_mock_sessions where id=sid and status='submitted' and result_snapshot=correction) then raise exception 'existing correction was lost';end if;
end $$;
rollback;
