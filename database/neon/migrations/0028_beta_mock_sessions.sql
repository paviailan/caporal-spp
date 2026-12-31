-- Provisional mock sessions are intentionally separate from published sessions
-- and from validated learning/planning attempts. The exact scoring guard is
-- equivalent to the published engine; only the start authorization differs.
-- Serialize withdrawal/release against new mock starts and official review/revision.
create or replace function app_private.guard_content_beta_insert() returns trigger language plpgsql set search_path=pg_catalog,app_private as $$
begin
 if new.kind='mock' then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||new.target_key,0));end if;
 if not exists(select from app_private.eligible_content_beta e where e.kind=new.kind and e.track_id=new.track_id and e.target_key=new.target_key and e.version=new.version) then
 raise exception 'provisional release requires exact eligible draft with sources' using errcode='23514';end if;
 new.released_at=clock_timestamp();return new;
end $$;
create function app_private.guard_content_beta_withdrawal() returns trigger language plpgsql set search_path=pg_catalog,app_private as $$
begin
 if new.kind='mock' then perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||new.target_key,0));end if;
 new.withdrawn_at=clock_timestamp();return new;
end $$;
create trigger guard_content_beta_withdrawal before insert on app_private.content_beta_withdrawals for each row execute function app_private.guard_content_beta_withdrawal();
revoke all on function app_private.guard_content_beta_withdrawal() from public;
-- Historical metadata only. The result reader still requires an owned, closed session.
create view app_private.beta_mock_release_history as
 select track_id,target_key,version,released_at from app_private.content_beta_releases where kind='mock';
revoke all on app_private.beta_mock_release_history from public;

create table app_private.candidate_beta_mock_sessions(
 id uuid primary key default gen_random_uuid(),
 candidate_id uuid not null references auth."user"(id) on delete cascade,
 preparation_id uuid not null,
 track_id text not null check(track_id in ('external-classic','external-spv')),
 release_kind text not null default 'mock' check(release_kind='mock'),
 subject_id text not null,
 version integer not null check(version>0),
 subject_title text not null,
 part_id text not null,
 constraint beta_mock_track_part_check check ((track_id='external-classic' and part_id in ('text-document-qcm','maths-qcm')) or (track_id='external-spv' and part_id in ('text-document-qcm','spv-competencies-qcm'))),
 part_snapshot jsonb not null check(jsonb_typeof(part_snapshot)='object'),
 answers jsonb not null default '{}'::jsonb check(jsonb_typeof(answers)='object'),
 status text not null default 'in-progress' check(status in ('in-progress','submitted','expired')),
 started_at timestamptz not null default clock_timestamp(),
 finished_at timestamptz,
 result_snapshot jsonb,
 foreign key(preparation_id,candidate_id,track_id) references app_private.candidate_preparations(id,candidate_id,track) on delete cascade,
 foreign key(release_kind,track_id,subject_id,version) references app_private.content_beta_releases(kind,track_id,target_key,version),
 check((part_snapshot->>'id') is not distinct from part_id and (part_snapshot->>'durationMinutes') is not distinct from '60'),
 check((status='in-progress' and finished_at is null and result_snapshot is null)
 or (status='submitted' and finished_at>=started_at and finished_at<started_at+interval '60 minutes' and jsonb_typeof(result_snapshot)='object')
 or (status='expired' and finished_at=started_at+interval '60 minutes' and jsonb_typeof(result_snapshot)='object')),
 check(status='in-progress' or (finished_at is not null and result_snapshot is not null))
);
create unique index candidate_beta_mock_active_idx on app_private.candidate_beta_mock_sessions(candidate_id,preparation_id) where status='in-progress';
create index candidate_beta_mock_history_idx on app_private.candidate_beta_mock_sessions(candidate_id,preparation_id,track_id,started_at desc,id);
revoke all on table app_private.candidate_beta_mock_sessions from public;

create function app_private.guard_beta_mock_session() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare draft_content jsonb; expected_part jsonb; item record; value jsonb; chosen jsonb; q jsonb; total integer:=0; points integer:=0; item_points integer; expected_items jsonb:='[]'::jsonb; expected_result jsonb;
begin
 if tg_op='INSERT' then
  if not exists(select from app_private.candidate_preparations where id=new.preparation_id and candidate_id=new.candidate_id and track=new.track_id and status='active') then raise exception 'mock preparation is not active' using errcode='23514';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||new.subject_id,0));
  select d.content into draft_content from app_private.active_content_beta_releases b
    join app_private.full_mock_subject_drafts d on d.subject_id=b.target_key and d.version=b.version and d.track=b.track_id
    where b.kind='mock' and b.target_key=new.subject_id and b.version=new.version and b.track_id=new.track_id;
  if not found then raise exception 'beta mock session requires current active provisional release' using errcode='23514'; end if;
  select part into expected_part from jsonb_array_elements(draft_content->'parts') part where part->>'id'=new.part_id;
  if expected_part is null or new.part_snapshot is distinct from expected_part or new.subject_title is distinct from draft_content->>'title'
   or new.status<>'in-progress' or new.answers<>'{}'::jsonb then raise exception 'invalid mock session snapshot' using errcode='23514'; end if;
 else
  if old.status<>'in-progress' or (new.id,new.candidate_id,new.preparation_id,new.track_id,new.release_kind,new.subject_id,new.version,new.subject_title,new.part_id,new.part_snapshot,new.started_at)
      is distinct from (old.id,old.candidate_id,old.preparation_id,old.track_id,old.release_kind,old.subject_id,old.version,old.subject_title,old.part_id,old.part_snapshot,old.started_at)
   then raise exception 'closed mock or subject snapshot is immutable' using errcode='23514'; end if;
  if new.status='in-progress' and statement_timestamp()>=old.started_at+interval '60 minutes' then raise exception 'mock deadline reached' using errcode='23514'; end if;
  if new.status<>'in-progress' and new.answers is distinct from old.answers then raise exception 'cannot change answers while closing mock' using errcode='23514'; end if;
  if new.status='submitted' and (statement_timestamp()>=old.started_at+interval '60 minutes' or new.finished_at is distinct from greatest(old.started_at,statement_timestamp())) then raise exception 'invalid mock submission time' using errcode='23514'; end if;
  if new.status='expired' and statement_timestamp()<old.started_at+interval '60 minutes' then raise exception 'mock deadline not reached' using errcode='23514'; end if;
 end if;
 for item in select key,val from jsonb_each(new.answers) as entries(key,val) loop
  if not exists(select from jsonb_array_elements(new.part_snapshot->'questions') question where question->>'id'=item.key)
   or jsonb_typeof(item.val)<>'array' then raise exception 'unknown mock answer' using errcode='23514'; end if;
  if jsonb_array_length(item.val)>4 or jsonb_array_length(item.val)<>(select count(distinct x) from jsonb_array_elements(item.val) x)
   or exists(select from jsonb_array_elements(item.val) x where x not in ('"A"'::jsonb,'"B"'::jsonb,'"C"'::jsonb,'"D"'::jsonb))
   then raise exception 'invalid mock choices' using errcode='23514'; end if;
 end loop;
 if new.status<>'in-progress' then
  for q in select * from jsonb_array_elements(new.part_snapshot->'questions') loop
   total:=total+1;
   chosen:=coalesce(new.answers->(q->>'id'),'[]'::jsonb);
   value:=q->'correctOptionIds';
   item_points:=0;
   if jsonb_array_length(chosen)=jsonb_array_length(value) and chosen @> value and value @> chosen then item_points:=1;end if;
   points:=points+item_points;
   select coalesce(jsonb_agg(x order by x),'[]'::jsonb) into chosen from jsonb_array_elements(chosen) x;
   expected_items:=expected_items||jsonb_build_array(jsonb_build_object('id',q->>'id','prompt',q->>'prompt','options',q->'options','selectedOptionIds',chosen,'correctOptionIds',value,'points',item_points,'explanation',q->>'explanation'));
  end loop;
  if total=0 then raise exception 'empty mock part' using errcode='23514';end if;
  expected_result:=jsonb_build_object('gradingVersion','exact-set-v1','points',points,'total',total,'percentage',round(points*100.0/total)::int,'items',expected_items);
  if new.result_snapshot is distinct from expected_result then raise exception 'mock score does not match answers' using errcode='23514'; end if;
 end if;
 return new;
end $$;
create trigger guard_beta_mock_session before insert or update on app_private.candidate_beta_mock_sessions
for each row execute function app_private.guard_beta_mock_session();
revoke all on function app_private.guard_beta_mock_session() from public;
