\set ON_ERROR_STOP on
-- Disposable CI role and synthetic fixtures, rolled back at end.
begin;
create role caporal_feedback_ci nologin nosuperuser nocreatedb nocreaterole nobypassrls;
grant usage on schema app_private to caporal_feedback_ci;
grant execute on function app_private.feedback_admin_queue(text,text,integer),app_private.feedback_admin_resolve(text,text,uuid,text) to caporal_feedback_ci;
insert into auth."user"(id,email) values ('c1000000-0000-4000-8000-000000000001','feedback-ci-reporter@example.test'),('c1000000-0000-4000-8000-000000000002','feedback-ci-editor@example.test'),('c1000000-0000-4000-8000-000000000003','feedback-ci-candidate@example.test'),('c1000000-0000-4000-8000-000000000004','feedback-ci-expert@example.test');
insert into app_private.user_roles(user_id,role) values ('c1000000-0000-4000-8000-000000000001','editor'),('c1000000-0000-4000-8000-000000000002','editor'),('c1000000-0000-4000-8000-000000000004','expert_validator');
insert into auth.session(token,"userId","expiresAt") values ('fixture-feedback-reporter-token','c1000000-0000-4000-8000-000000000001',now()+interval '1 hour'),('fixture-feedback-editor-token','c1000000-0000-4000-8000-000000000002',now()+interval '1 hour'),('fixture-feedback-candidate-token','c1000000-0000-4000-8000-000000000003',now()+interval '1 hour'),('fixture-feedback-expert-token','c1000000-0000-4000-8000-000000000004',now()+interval '1 hour'),('fixture-feedback-expired-token','c1000000-0000-4000-8000-000000000002',now()-interval '1 hour');
insert into app_private.candidate_profiles(id,display_name) values ('c1000000-0000-4000-8000-000000000001','Synthetic report');
insert into app_private.candidate_preparations(id,candidate_id,track,target_exam_date,weekly_availability,weekly_target_minutes) values ('c1000000-0000-4000-8000-000000000005','c1000000-0000-4000-8000-000000000001','external-classic','2027-06-20','[{"weekday":1,"minutes":90}]',60);
insert into app_private.content_reports(id,reporter_id,preparation_id,track_id,kind,target_key,version_ref,item_key,title,category,description) values ('c1000000-0000-4000-8000-000000000006','c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000005','external-classic','annale','synthetic','v1','','Synthetic title','incorrect','Synthetic error');
insert into app_private.pedagogical_domains(track_id,id,label) values ('external-classic','feedback-ci','Fixture');
insert into app_private.pedagogical_chapters(track_id,domain_id,id,label) values ('external-classic','feedback-ci','FEEDBACK-CI','Fixture');
insert into app_private.learning_objectives(track_id,domain_id,chapter_id,id,label) values ('external-classic','feedback-ci','FEEDBACK-CI','FEEDBACK-OBJ','Fixture');
insert into app_private.questions(id,stable_key,track_id,domain_id,chapter_id,learning_objective_id,status,current_version) values ('c1000000-0000-4000-8000-000000000007','feedback-ci-question','external-classic','feedback-ci','FEEDBACK-CI','FEEDBACK-OBJ','draft',1);
insert into app_private.question_versions(question_id,version,prompt,explanation,difficulty,estimated_seconds,correct_option_id) values ('c1000000-0000-4000-8000-000000000007',1,'Synthetic question','Synthetic explanation',1,30,'c1000000-0000-4000-8000-000000000008');
insert into app_private.question_options(id,question_id,version,option_text,position) select case when i=1 then 'c1000000-0000-4000-8000-000000000008'::uuid else gen_random_uuid() end,'c1000000-0000-4000-8000-000000000007',1,'Synthetic option '||i,i from generate_series(1,4) i;
insert into app_private.question_reports(id,reporter_id,question_id,question_version,prompt_snapshot,category,description) values ('c1000000-0000-4000-8000-000000000009','c1000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000007',1,'Synthetic question','other','Synthetic report');
do $$ begin
 if has_function_privilege('public','app_private.feedback_admin_queue(text,text,integer)','execute') or has_function_privilege('public','app_private.feedback_admin_resolve(text,text,uuid,text)','execute') then raise exception 'public capability';end if;
 if has_function_privilege('caporal_feedback_ci','app_private.feedback_admin_actor(text,boolean)','execute') or has_table_privilege('caporal_feedback_ci','auth.session','select') or has_table_privilege('caporal_feedback_ci','app_private.content_reports','select') or has_table_privilege('caporal_feedback_ci','app_private.classic_feedback_triage','insert') or has_table_privilege('caporal_feedback_ci','app_private.questions','update') then raise exception 'direct table or actor capability';end if;
end $$;
set local role caporal_feedback_ci;
do $$ declare c uuid:='c1000000-0000-4000-8000-000000000006';q uuid:='c1000000-0000-4000-8000-000000000009';d boolean;
begin
 begin perform * from app_private.feedback_admin_queue('invalid-fixture-token','all',0);raise exception 'invalid token accepted';exception when sqlstate '28000' then null;end;
 begin perform * from app_private.feedback_admin_queue('fixture-feedback-expired-token','all',0);raise exception 'expired token accepted';exception when sqlstate '28000' then null;end;
 begin perform * from app_private.feedback_admin_queue('fixture-feedback-candidate-token','all',0);raise exception 'candidate allowed';exception when sqlstate '42501' then null;end;
 begin perform * from app_private.feedback_admin_resolve('fixture-feedback-candidate-token','content',c,'no');raise exception 'candidate mutation allowed';exception when sqlstate '42501' then null;end;
 if (select count(*) from app_private.feedback_admin_queue('fixture-feedback-expert-token','all',0))<>2 or exists(select from app_private.feedback_admin_queue('fixture-feedback-expert-token','all',0) where can_resolve) then raise exception 'expert read scope';end if;
 begin perform * from app_private.feedback_admin_resolve('fixture-feedback-expert-token','content',c,'no');raise exception 'expert mutation allowed';exception when sqlstate '42501' then null;end;
 begin perform * from app_private.feedback_admin_resolve('fixture-feedback-reporter-token','content',c,'no');raise exception 'self mutation allowed';exception when sqlstate '42501' then null;end;
 begin perform * from app_private.feedback_admin_resolve('fixture-feedback-editor-token','classic',c,'no');raise exception 'wrong source allowed';exception when sqlstate 'P0002' then null;end;
 select duplicate into d from app_private.feedback_admin_resolve('fixture-feedback-editor-token','content',c,'Synthetic response');if d then raise exception 'first close duplicate';end if;
 select duplicate into d from app_private.feedback_admin_resolve('fixture-feedback-editor-token','content',c,'Synthetic response');if not d then raise exception 'retry failed';end if;
 begin perform * from app_private.feedback_admin_resolve('fixture-feedback-editor-token','content',c,'Overwrite');raise exception 'overwrite allowed';exception when unique_violation then null;end;
 select duplicate into d from app_private.feedback_admin_resolve('fixture-feedback-editor-token','classic',q,'Synthetic triage');if d then raise exception 'first classic duplicate';end if;
 select duplicate into d from app_private.feedback_admin_resolve('fixture-feedback-editor-token','classic',q,'Synthetic triage');if not d then raise exception 'classic retry failed';end if;
 if (select count(*) from app_private.feedback_admin_queue('fixture-feedback-editor-token','resolved',0))<>2 or exists(select from app_private.feedback_admin_queue('fixture-feedback-editor-token','resolved',0) where can_resolve) then raise exception 'closed queue incorrect';end if;
end $$;
reset role;
do $$ begin
 if (select status from app_private.questions where id='c1000000-0000-4000-8000-000000000007')<>'draft' or (select status from app_private.question_reports where id='c1000000-0000-4000-8000-000000000009')<>'open' then raise exception 'content or legacy editorial decision modified';end if;
 begin update app_private.classic_feedback_triage set resolution='altered';raise exception 'triage mutated';exception when check_violation then null;end;
end $$;
update app_private.user_roles set revoked_at=clock_timestamp() where user_id='c1000000-0000-4000-8000-000000000002' and role='editor';
set local role caporal_feedback_ci;
do $$ begin begin perform * from app_private.feedback_admin_queue('fixture-feedback-editor-token','all',0);raise exception 'revoked role accepted';exception when sqlstate '42501' then null;end;end $$;
reset role;
rollback;
