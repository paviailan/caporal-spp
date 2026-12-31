\set ON_ERROR_STOP on
begin;
insert into auth."user"(id,email) values ('a9000000-0000-4000-8000-000000000001','content-report-candidate@example.test'),('a9000000-0000-4000-8000-000000000002','content-report-editor@example.test'),('a9000000-0000-4000-8000-000000000003','content-report-other@example.test');
insert into app_private.candidate_profiles(id,display_name) values ('a9000000-0000-4000-8000-000000000001','Synthetic report');
insert into app_private.candidate_preparations(id,candidate_id,track,target_exam_date,weekly_availability,weekly_target_minutes) values ('a9000000-0000-4000-8000-000000000004','a9000000-0000-4000-8000-000000000001','external-classic','2027-06-20','[{"weekday":1,"minutes":90}]',60);
insert into app_private.user_roles(user_id,role) values ('a9000000-0000-4000-8000-000000000002','editor');
insert into app_private.content_reports(id,reporter_id,preparation_id,track_id,kind,target_key,version_ref,item_key,title,category,description) values ('a9000000-0000-4000-8000-000000000005','a9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-000000000004','external-classic','annale','synthetic','v1','','Synthetic title','incorrect','Synthetic error');
do $$ begin
 begin
 insert into app_private.content_reports(reporter_id,preparation_id,track_id,kind,target_key,version_ref,item_key,title,category,description) values ('a9000000-0000-4000-8000-000000000003','a9000000-0000-4000-8000-000000000004','external-classic','annale','synthetic','v1','','Synthetic title','incorrect','Synthetic error');raise exception 'foreign preparation allowed';exception when foreign_key_violation then null;end;
 begin
 insert into app_private.content_reports(reporter_id,preparation_id,track_id,kind,target_key,version_ref,item_key,title,category,description) values ('a9000000-0000-4000-8000-000000000001','a9000000-0000-4000-8000-000000000004','external-classic','annale','synthetic','v1','','Synthetic title','incorrect','Synthetic error');raise exception 'duplicate allowed';exception when unique_violation then null;end;
 begin
 insert into app_private.content_report_resolutions(report_id,resolved_by,resolution) values ('a9000000-0000-4000-8000-000000000005','a9000000-0000-4000-8000-000000000003','fake');raise exception 'noneditor resolved';exception when insufficient_privilege then null;end;
 begin
 update app_private.content_reports set description='altered' where id='a9000000-0000-4000-8000-000000000005';raise exception 'report mutated';exception when check_violation then null;end;
 if has_table_privilege('public','app_private.content_reports','select') then raise exception 'public access';end if;
end $$;
insert into app_private.content_report_resolutions(report_id,resolved_by,resolution) values ('a9000000-0000-4000-8000-000000000005','a9000000-0000-4000-8000-000000000002','Synthetic response');
do $$ begin begin delete from app_private.content_report_resolutions where report_id='a9000000-0000-4000-8000-000000000005';raise exception 'resolution mutated';exception when check_violation then null;end;end $$;
rollback;
