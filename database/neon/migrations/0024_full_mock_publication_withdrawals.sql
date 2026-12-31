-- Withdrawal is a separate immutable administrative event. The latest published version
-- remains the pointer even if withdrawn, so an older publication never resurfaces.
create table app_private.full_mock_subject_withdrawals (
 subject_id text not null,
 version integer not null,
 withdrawn_by uuid not null references auth."user"(id),
 reason text not null check(char_length(reason) between 1 and 2000 and reason=btrim(reason) and reason ~ '[^[:space:]]'),
 withdrawn_at timestamptz not null default clock_timestamp(),
 primary key(subject_id,version),
 foreign key(subject_id,version) references app_private.full_mock_subject_publications(subject_id,version)
);
revoke all on table app_private.full_mock_subject_withdrawals from public;
create function app_private.guard_full_mock_withdrawal() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare current_version integer;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||new.subject_id,0));
 select version into current_version from app_private.full_mock_subject_publications where subject_id=new.subject_id order by version desc limit 1 for share;
 if not found or current_version<>new.version then raise exception 'mock withdrawal requires latest publication' using errcode='23514';end if;
 perform 1 from app_private.user_roles where user_id=new.withdrawn_by and role='admin' and revoked_at is null for share;
 if not found then raise exception 'unauthorized mock withdrawal' using errcode='42501';end if;
 new.withdrawn_at=clock_timestamp();
 return new;
end $$;
create trigger guard_full_mock_withdrawal before insert on app_private.full_mock_subject_withdrawals
for each row execute function app_private.guard_full_mock_withdrawal();
create function app_private.guard_full_mock_withdrawal_immutable() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
begin
 raise exception 'mock withdrawal records are immutable' using errcode='23514';
end $$;
create trigger guard_full_mock_withdrawal_immutable before update or delete on app_private.full_mock_subject_withdrawals
for each row execute function app_private.guard_full_mock_withdrawal_immutable();
revoke all on function app_private.guard_full_mock_withdrawal(),app_private.guard_full_mock_withdrawal_immutable() from public;

-- Only new starts check withdrawal; existing pinned sessions are unaffected.
create or replace function app_private.guard_full_mock_session() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare draft_content jsonb; expected_part jsonb; item record; value jsonb; chosen jsonb; q jsonb; total integer:=0; points integer:=0; item_points integer; expected_items jsonb:='[]'::jsonb; expected_result jsonb;
begin
 if tg_op='INSERT' then
  if not exists(select from app_private.candidate_preparations where id=new.preparation_id and candidate_id=new.candidate_id and track=new.track_id and status='active') then raise exception 'mock preparation is not active' using errcode='23514';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||new.subject_id,0));
  select d.content into draft_content from app_private.full_mock_subject_publications p
    join app_private.full_mock_subject_drafts d on d.subject_id=p.subject_id and d.version=p.version
    where p.subject_id=new.subject_id and p.version=new.version and p.track=new.track_id
      and not exists(select from app_private.full_mock_subject_publications newer where newer.subject_id=p.subject_id and newer.version>p.version)
      and not exists(select from app_private.full_mock_subject_withdrawals w where w.subject_id=p.subject_id and w.version=p.version);
  if not found then raise exception 'mock session requires current published version' using errcode='23514'; end if;
  select part into expected_part from jsonb_array_elements(draft_content->'parts') part where part->>'id'=new.part_id;
  if expected_part is null or new.part_snapshot is distinct from expected_part or new.subject_title is distinct from draft_content->>'title'
   or new.status<>'in-progress' or new.answers<>'{}'::jsonb then raise exception 'invalid mock session snapshot' using errcode='23514'; end if;
 else
  if old.status<>'in-progress' or (new.id,new.candidate_id,new.preparation_id,new.track_id,new.subject_id,new.version,new.subject_title,new.part_id,new.part_snapshot,new.started_at)
      is distinct from (old.id,old.candidate_id,old.preparation_id,old.track_id,old.subject_id,old.version,old.subject_title,old.part_id,old.part_snapshot,old.started_at)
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
