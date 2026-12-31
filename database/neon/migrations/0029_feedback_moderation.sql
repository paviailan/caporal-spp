-- A dedicated moderation capability: no table grants to the feedback runtime,
-- no candidate grant changes, no content edits or automatic qualification.
create table app_private.classic_feedback_triage(
 report_id uuid primary key references app_private.question_reports(id) on delete restrict,
 resolved_by uuid not null references auth."user"(id) on delete restrict,
 resolution text not null check(length(btrim(resolution)) between 1 and 2000),
 resolved_at timestamptz not null default clock_timestamp()
);
revoke all on app_private.classic_feedback_triage from public;
create function app_private.guard_classic_feedback_triage() returns trigger
language plpgsql set search_path=pg_catalog,app_private as $$
begin
 perform 1 from app_private.user_roles where user_id=new.resolved_by and role in ('editor','admin') and revoked_at is null for share;
 if not found then raise exception 'qualified editorial role required' using errcode='42501';end if;
 if exists(select from app_private.question_reports where id=new.report_id and (reporter_id=new.resolved_by or status='resolved')) then
  raise exception 'cannot triage own or already editorially resolved report' using errcode='42501';end if;
 new.resolved_at=clock_timestamp();return new;
end $$;
create trigger guard_classic_feedback_triage before insert on app_private.classic_feedback_triage for each row execute function app_private.guard_classic_feedback_triage();
create trigger prevent_classic_feedback_mutation before update or delete on app_private.classic_feedback_triage for each row execute function app_private.prevent_content_report_mutation();
revoke all on function app_private.guard_classic_feedback_triage() from public;

-- The proof is the live, opaque session token, not a caller-supplied actor UUID.
-- The dedicated runtime cannot read auth.session; only this internal helper can.
-- Locks serialize with session revocation and editorial-role revocation.
create function app_private.feedback_admin_actor(p_token text,p_write boolean)
returns uuid language plpgsql security definer set search_path=pg_catalog,app_private as $$
declare v_actor uuid;v_roles text[];
begin
 if p_token is null or length(p_token)<16 or length(p_token)>512 or p_write is null then
  raise exception 'valid session required' using errcode='28000';end if;
 select s."userId" into v_actor from auth.session s where s.token=p_token and s."expiresAt">clock_timestamp() for share;
 if not found then raise exception 'valid session required' using errcode='28000';end if;
 select array_agg(r.role) into v_roles from (select role from app_private.user_roles where user_id=v_actor and revoked_at is null for share) r;
 if not coalesce(v_roles && array['editor','admin']::text[],false) and (p_write or not coalesce(v_roles && array['expert_validator']::text[],false)) then
  raise exception 'editorial role required' using errcode='42501';end if;
 return v_actor;
end $$;
revoke all on function app_private.feedback_admin_actor(text,boolean) from public;

create function app_private.feedback_admin_queue(p_token text,p_filter text,p_offset integer)
returns table(source text,id uuid,kind text,track_id text,target_key text,version_ref text,item_key text,title text,category text,description text,suggested_answer text,created_at timestamptz,resolution text,resolved_at timestamptz,can_resolve boolean)
language plpgsql security definer set search_path=pg_catalog,app_private as $$
declare v_actor uuid;v_edit boolean;
begin
 v_actor:=app_private.feedback_admin_actor(p_token,false);
 if p_filter is null or p_filter not in ('open','resolved','all') or p_offset is null or p_offset<0 or p_offset>5000 then
  raise exception 'invalid queue filter' using errcode='22023';end if;
 select exists(select from app_private.user_roles where user_id=v_actor and role in ('editor','admin') and revoked_at is null) into v_edit;
 return query with all_reports as (
  select 'content'::text as source,r.id,r.kind,r.track_id,r.target_key,r.version_ref,r.item_key,r.title,r.category,r.description,null::text as suggested_answer,r.created_at,x.resolution,x.resolved_at,(v_edit and x.report_id is null and r.reporter_id<>v_actor) as can_resolve
  from app_private.content_reports r left join app_private.content_report_resolutions x on x.report_id=r.id
  union all
  select 'classic'::text,r.id,'classic-question'::text,q.track_id,r.question_id::text,r.question_version::text,''::text,r.prompt_snapshot,r.category,r.description,r.suggested_answer,r.created_at,coalesce(x.resolution,r.admin_comment),coalesce(x.resolved_at,r.resolved_at),(v_edit and x.report_id is null and r.status<>'resolved' and r.reporter_id<>v_actor)
  from app_private.question_reports r join app_private.questions q on q.id=r.question_id left join app_private.classic_feedback_triage x on x.report_id=r.id
 ) select a.source,a.id,a.kind,a.track_id,a.target_key,a.version_ref,a.item_key,a.title,a.category,a.description,a.suggested_answer,a.created_at,a.resolution,a.resolved_at,a.can_resolve
 from all_reports a where p_filter='all' or (p_filter='open' and a.resolved_at is null) or (p_filter='resolved' and a.resolved_at is not null)
 order by a.created_at desc,a.id desc,a.source limit 51 offset p_offset;
end $$;
revoke all on function app_private.feedback_admin_queue(text,text,integer) from public;

create function app_private.feedback_admin_resolve(p_token text,p_source text,p_report_id uuid,p_resolution text)
returns table(id uuid,duplicate boolean)
language plpgsql security definer set search_path=pg_catalog,app_private as $$
declare v_actor uuid;v_reporter uuid;v_legacy_status text;v_existing_actor uuid;v_existing_resolution text;v_inserted uuid;
begin
 v_actor:=app_private.feedback_admin_actor(p_token,true);
 if p_source is null or p_source not in ('content','classic') or p_report_id is null or p_resolution is null or length(btrim(p_resolution)) not between 1 and 2000 then
  raise exception 'invalid resolution' using errcode='22023';end if;
 p_resolution:=btrim(p_resolution);
 if p_source='content' then
  select r.reporter_id into v_reporter from app_private.content_reports r where r.id=p_report_id for share;
 else
  select r.reporter_id,r.status into v_reporter,v_legacy_status from app_private.question_reports r where r.id=p_report_id for share;
 end if;
 if not found then raise exception 'report not found' using errcode='P0002';end if;
 if v_actor=v_reporter then raise exception 'cannot close own report' using errcode='42501';end if;
 if v_legacy_status='resolved' then raise exception 'already editorially resolved' using errcode='23505';end if;
 if p_source='content' then
  insert into app_private.content_report_resolutions(report_id,resolved_by,resolution) values(p_report_id,v_actor,p_resolution) on conflict(report_id) do nothing returning report_id into v_inserted;
  if v_inserted is null then select resolved_by,resolution into v_existing_actor,v_existing_resolution from app_private.content_report_resolutions where report_id=p_report_id;end if;
 else
  insert into app_private.classic_feedback_triage(report_id,resolved_by,resolution) values(p_report_id,v_actor,p_resolution) on conflict(report_id) do nothing returning report_id into v_inserted;
  if v_inserted is null then select resolved_by,resolution into v_existing_actor,v_existing_resolution from app_private.classic_feedback_triage where report_id=p_report_id;end if;
 end if;
 if v_inserted is not null then return query select v_inserted,false;return;end if;
 if v_existing_actor=v_actor and v_existing_resolution=p_resolution then return query select p_report_id,true;return;end if;
 raise exception 'already resolved' using errcode='23505';
end $$;
revoke all on function app_private.feedback_admin_resolve(text,text,uuid,text) from public;
