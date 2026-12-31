\set ON_ERROR_STOP on
-- Version-pinned provisional release smoke; synthetic rows only, transaction rolled back.
begin;
insert into app_private.pedagogical_domains(track_id,id,label) values ('external-spv','beta-ci','Beta CI');
insert into app_private.pedagogical_chapters(track_id,domain_id,id,label) values ('external-spv','beta-ci','BETA-CI','Beta CI');
insert into app_private.learning_objectives(track_id,domain_id,chapter_id,id,label) values ('external-spv','beta-ci','BETA-CI','BETA-OBJ','Synthetic objective');
do $$
declare q uuid:='b7000000-0000-4000-8000-000000000001'; l uuid:='b7000000-0000-4000-8000-000000000002'; opt uuid:='b7000000-0000-4000-8000-000000000003'; subj text:='beta-mock-ci'; payload jsonb;
begin
 insert into app_private.questions(id,stable_key,track_id,domain_id,chapter_id,learning_objective_id,status,current_version) values(q,'beta-ci-question','external-spv','beta-ci','BETA-CI','BETA-OBJ','draft',1);
 insert into app_private.question_versions(question_id,version,prompt,explanation,difficulty,estimated_seconds,correct_option_id) values(q,1,'Synthetic question','Synthetic explanation',1,30,opt);
 insert into app_private.question_options(id,question_id,version,option_text,position) select case when i=1 then opt else gen_random_uuid() end,q,1,'Synthetic option '||i,i from generate_series(1,4) i;
 begin insert into app_private.content_beta_releases(kind,track_id,target_key,version,release_note) values('question','external-spv',q::text,1,'Synthetic authorization');raise exception 'question without source released';exception when check_violation then null;end;
 insert into app_private.question_sources(question_id,version,source_type,title,issuer,reference,url,verified_at) values(q,1,'institutional','Synthetic reference','Fixture','Section 1','https://example.test/',current_date);
 insert into app_private.lesson_versions(id,track_id,domain_id,chapter_id,version,content) values(l,'external-spv','beta-ci','BETA-CI',1,'{"objectiveIds":["BETA-OBJ"],"sources":[{"title":"Synthetic reference","reference":"Section 1","url":"https://example.test/"}]}');
 begin insert into app_private.content_beta_releases(kind,track_id,target_key,version,release_note) values('lesson','external-classic',l::text,1,'Synthetic authorization');raise exception 'wrong track released';exception when check_violation then null;end;
 begin insert into app_private.content_beta_releases(kind,track_id,target_key,version,release_note) values('question','external-spv',q::text,2,'Synthetic authorization');raise exception 'missing version released';exception when check_violation then null;end;
 payload:=jsonb_build_object('id',subj,'version',1,'track','external-spv','status','draft','title','Synthetic exam','parts','[]'::jsonb,'sources','[{"title":"Fixture 1","reference":"Section 1","url":"https://example.test/a"},{"title":"Fixture 2","reference":"Section 2","url":"https://example.test/b"},{"title":"Fixture 3","reference":"Section 3","url":"https://example.test/c"},{"title":"Fixture 4","reference":"Section 4","url":"https://example.test/d"}]'::jsonb);
 insert into app_private.full_mock_subject_drafts(subject_id,version,track,content) values(subj,1,'external-spv',payload);
 insert into app_private.content_beta_releases(kind,track_id,target_key,version,release_note) values('question','external-spv',q::text,1,'Synthetic authorization'),('lesson','external-spv',l::text,1,'Synthetic authorization'),('mock','external-spv',subj,1,'Synthetic authorization');
 if (select count(*) from app_private.active_content_beta_releases where target_key in(q::text,l::text,subj))<>3 then raise exception 'exact drafts not visible';end if;
 if exists(select from app_private.full_mock_subject_publications where subject_id=subj) or exists(select from app_private.editorial_reviews where question_id=q) or exists(select from app_private.lesson_reviews where lesson_version_id=l) or (select status from app_private.questions where id=q)<>'draft' or (select status from app_private.lesson_versions where id=l)<>'draft' then raise exception 'provisional release incorrectly altered publication or reviews';end if;
 begin update app_private.content_beta_releases set release_note='different' where target_key=q::text;raise exception 'release mutated';exception when check_violation then null;end;
 insert into app_private.content_beta_withdrawals(kind,track_id,target_key,version,reason) values('lesson','external-spv',l::text,1,'Synthetic withdrawal');
 if exists(select from app_private.active_content_beta_releases where target_key=l::text) then raise exception 'withdrawn beta visible';end if;
 if has_table_privilege('public','app_private.active_content_beta_releases','select') then raise exception 'public access';end if;
end $$;
rollback;
