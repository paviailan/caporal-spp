begin;
do $$
begin
 insert into app_private.full_mock_subject_drafts(subject_id,version,track,content) values
 ('test-original-subject',1,'external-classic','{"id":"test-original-subject","version":1,"track":"external-classic","status":"draft","parts":[]}');
 insert into app_private.full_mock_subject_drafts(subject_id,version,track,content) values
 ('test-original-subject',2,'external-classic','{"id":"test-original-subject","version":2,"track":"external-classic","status":"draft","parts":[]}');
 begin
  update app_private.full_mock_subject_drafts set content=content where subject_id='test-original-subject';
  raise exception 'update accepted';
 exception when check_violation then null; end;
 begin
  delete from app_private.full_mock_subject_drafts where subject_id='test-original-subject';
  raise exception 'delete accepted';
 exception when check_violation then null; end;
 begin
  insert into app_private.full_mock_subject_drafts(subject_id,version,track,content) values
  ('test-published-subject',1,'external-classic','{"id":"test-published-subject","version":1,"track":"external-classic","status":"published","parts":[]}');
  raise exception 'publication accepted';
 exception when check_violation then null; end;
 begin
  insert into app_private.full_mock_subject_drafts(subject_id,version,track,content) values
  ('test-mismatch',1,'external-classic','{"id":"test-other","version":1,"track":"external-classic","status":"draft","parts":[]}');
  raise exception 'mismatched id accepted';
 exception when check_violation then null; end;
 if (select count(*) from app_private.full_mock_subject_drafts where subject_id='test-original-subject')<>2 then raise exception 'version history missing'; end if;
end $$;
rollback;
