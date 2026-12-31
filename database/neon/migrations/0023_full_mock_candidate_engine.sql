-- Publish only through a future explicit administrative action; no published rows seeded.
create table app_private.full_mock_subject_publications(
 subject_id text not null,
 version integer not null,
 track text not null check(track='external-classic'),
 published_by uuid not null references auth."user"(id),
 published_at timestamptz not null default clock_timestamp(),
 primary key(subject_id,version),
 foreign key(subject_id,version) references app_private.full_mock_subject_drafts(subject_id,version),
 unique(subject_id,version,track)
);
revoke all on table app_private.full_mock_subject_publications from public;
create function app_private.guard_full_mock_publication() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare current_version integer; author_id uuid; current_track text;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||new.subject_id,0));
 select version,authored_by,track into current_version,author_id,current_track from app_private.full_mock_subject_drafts
  where subject_id=new.subject_id order by version desc limit 1 for share;
 if not found or current_version<>new.version or current_track<>new.track then raise exception 'mock publication requires latest version' using errcode='23514'; end if;
 if author_id is not null and author_id=new.published_by then raise exception 'mock author cannot publish own version' using errcode='42501'; end if;
 perform 1 from app_private.user_roles where user_id=new.published_by and role='admin' and revoked_at is null for share;
 if not found then raise exception 'unauthorized mock publisher' using errcode='42501'; end if;
 if (select count(*) from app_private.full_mock_subject_reviews where subject_id=new.subject_id and version=new.version and decision='approved' and stage in ('source','pedagogical'))<>2
 or exists(select from app_private.full_mock_subject_reviews where subject_id=new.subject_id and version=new.version and decision='rejected')
 then raise exception 'two approved reviews required' using errcode='23514'; end if;
 new.published_at=clock_timestamp();
 return new;
end $$;
create trigger guard_full_mock_publication before insert on app_private.full_mock_subject_publications
for each row execute function app_private.guard_full_mock_publication();
create function app_private.guard_full_mock_publication_immutable() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
begin
 raise exception 'mock publication records are immutable' using errcode='23514';
end $$;
create trigger guard_full_mock_publication_immutable before update or delete on app_private.full_mock_subject_publications
for each row execute function app_private.guard_full_mock_publication_immutable();
revoke all on function app_private.guard_full_mock_publication(),app_private.guard_full_mock_publication_immutable() from public;

create table app_private.candidate_full_mock_sessions(
 id uuid primary key default gen_random_uuid(),
 candidate_id uuid not null references auth."user"(id) on delete cascade,
 preparation_id uuid not null,
 track_id text not null check(track_id='external-classic'),
 subject_id text not null,
 version integer not null check(version>0),
 subject_title text not null,
 part_id text not null check(part_id in ('text-document-qcm','maths-qcm')),
 part_snapshot jsonb not null check(jsonb_typeof(part_snapshot)='object'),
 answers jsonb not null default '{}'::jsonb check(jsonb_typeof(answers)='object'),
 status text not null default 'in-progress' check(status in ('in-progress','submitted','expired')),
 started_at timestamptz not null default clock_timestamp(),
 finished_at timestamptz,
 result_snapshot jsonb,
 foreign key(preparation_id,candidate_id,track_id) references app_private.candidate_preparations(id,candidate_id,track) on delete cascade,
 foreign key(subject_id,version,track_id) references app_private.full_mock_subject_publications(subject_id,version,track),
 check((part_snapshot->>'id') is not distinct from part_id and (part_snapshot->>'durationMinutes') is not distinct from '60'),
 check((status='in-progress' and finished_at is null and result_snapshot is null)
 or (status='submitted' and finished_at>=started_at and finished_at<started_at+interval '60 minutes' and jsonb_typeof(result_snapshot)='object')
 or (status='expired' and finished_at=started_at+interval '60 minutes' and jsonb_typeof(result_snapshot)='object')),
 check(status='in-progress' or (finished_at is not null and result_snapshot is not null))
);
create unique index candidate_full_mock_active_idx on app_private.candidate_full_mock_sessions(candidate_id,preparation_id) where status='in-progress';
create index candidate_full_mock_history_idx on app_private.candidate_full_mock_sessions(candidate_id,preparation_id,track_id,started_at desc,id);
revoke all on table app_private.candidate_full_mock_sessions from public;

create function app_private.guard_full_mock_session() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
declare draft_content jsonb; expected_part jsonb; item record; value jsonb; chosen jsonb; q jsonb; total integer:=0; points integer:=0; item_points integer; expected_items jsonb:='[]'::jsonb; expected_result jsonb;
begin
 if tg_op='INSERT' then
  if not exists(select from app_private.candidate_preparations where id=new.preparation_id and candidate_id=new.candidate_id and track=new.track_id and status='active') then raise exception 'mock preparation is not active' using errcode='23514';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('full-mock:'||new.subject_id,0));
  select d.content into draft_content from app_private.full_mock_subject_publications p
    join app_private.full_mock_subject_drafts d on d.subject_id=p.subject_id and d.version=p.version
    where p.subject_id=new.subject_id and p.version=new.version and p.track=new.track_id
      and not exists(select from app_private.full_mock_subject_publications newer where newer.subject_id=p.subject_id and newer.version>p.version);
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
create trigger guard_full_mock_session before insert or update on app_private.candidate_full_mock_sessions
for each row execute function app_private.guard_full_mock_session();
revoke all on function app_private.guard_full_mock_session() from public;
