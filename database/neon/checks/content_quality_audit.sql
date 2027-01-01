-- Read-only pre-release check. No candidate/auth data, answer keys or question text
-- are returned. Run with psql against the intended isolated editorial database.
-- Structural checks never substitute for qualified pedagogical validation.
with current_questions as (
 select q.id,q.track_id,q.domain_id,q.chapter_id,q.learning_objective_id,q.status,q.current_version,v.prompt,v.explanation,v.correct_option_id
 from app_private.questions q join app_private.question_versions v on v.question_id=q.id and v.version=q.current_version
), question_checks as (
 select q.*, (select count(*) from app_private.question_options o where o.question_id=q.id and o.version=q.current_version) as option_count,
 (select count(distinct lower(regexp_replace(btrim(o.option_text),'[[:space:]]+',' ','g'))) from app_private.question_options o where o.question_id=q.id and o.version=q.current_version) as distinct_options,
 exists(select from app_private.question_options o where o.question_id=q.id and o.version=q.current_version and o.id=q.correct_option_id) as valid_key,
 (select count(*) from app_private.question_sources s where s.question_id=q.id and s.version=q.current_version) as sources,
 exists(select from app_private.question_sources s where s.question_id=q.id and s.version=q.current_version and s.url is not null) as external_ref,
 exists(select from app_private.question_sources s where s.question_id=q.id and s.version=q.current_version and s.source_type='original_content') as original_ref
 from current_questions q
), coverage as (
 select o.track_id,count(*)::int as objectives,
 count(*) filter(where exists(select from current_questions q where q.track_id=o.track_id and q.domain_id=o.domain_id and q.chapter_id=o.chapter_id and q.learning_objective_id=o.id and q.status='published'))::int as standard_covered,
 count(*) filter(where exists(select from current_questions q where q.track_id=o.track_id and q.domain_id=o.domain_id and q.chapter_id=o.chapter_id and q.learning_objective_id=o.id and (q.status='published' or exists(select from app_private.active_content_beta_releases b where b.kind='question' and b.track_id=q.track_id and b.target_key=q.id::text and b.version=q.current_version))))::int as with_beta
 from app_private.learning_objectives o group by o.track_id
), lesson_checks as (
 select l.id,l.track_id,l.chapter_id,l.version,l.content,
 jsonb_array_length(case when jsonb_typeof(l.content->'sources')='array' then l.content->'sources' else '[]'::jsonb end) as sources,
 jsonb_array_length(case when jsonb_typeof(l.content->'objectiveIds')='array' then l.content->'objectiveIds' else '[]'::jsonb end) as objectives
 from app_private.lesson_versions l
), mock_questions as (
 select m.subject_id,m.track,m.version,q.q
 from app_private.full_mock_subject_drafts m cross join lateral jsonb_array_elements(case when jsonb_typeof(m.content->'parts')='array' then m.content->'parts' else '[]'::jsonb end) p(part)
 cross join lateral jsonb_array_elements(case when jsonb_typeof(p.part->'questions')='array' then p.part->'questions' else '[]'::jsonb end) q(q)
), mock_checks as (
 select m.*,jsonb_array_length(case when jsonb_typeof(q->'options')='array' then q->'options' else '[]'::jsonb end) as options,
 jsonb_array_length(case when jsonb_typeof(q->'correctOptionIds')='array' then q->'correctOptionIds' else '[]'::jsonb end) as keys,
 (select count(distinct lower(regexp_replace(btrim(o->>'text'),'[[:space:]]+',' ','g'))) from jsonb_array_elements(case when jsonb_typeof(q->'options')='array' then q->'options' else '[]'::jsonb end) o) as distinct_options,
 (select count(distinct k) from jsonb_array_elements_text(case when jsonb_typeof(q->'correctOptionIds')='array' then q->'correctOptionIds' else '[]'::jsonb end) k) as distinct_keys,
 not exists(select from jsonb_array_elements_text(case when jsonb_typeof(q->'correctOptionIds')='array' then q->'correctOptionIds' else '[]'::jsonb end) k where not exists(select from jsonb_array_elements(case when jsonb_typeof(q->'options')='array' then q->'options' else '[]'::jsonb end) o where o->>'id'=k)) as valid_keys
 from mock_questions m
), links as (
 select s.url from app_private.question_sources s where s.url is not null
 union all select s->>'url' from lesson_checks l cross join lateral jsonb_array_elements(case when jsonb_typeof(l.content->'sources')='array' then l.content->'sources' else '[]'::jsonb end) s where s->>'url' is not null
 union all select s->>'url' from app_private.full_mock_subject_drafts m cross join lateral jsonb_array_elements(case when jsonb_typeof(m.content->'sources')='array' then m.content->'sources' else '[]'::jsonb end) s where s->>'url' is not null
)
select jsonb_build_object(
 'objective_coverage',(select jsonb_agg(to_jsonb(c) order by c.track_id) from coverage c),
 'qcm',(select jsonb_build_object('total',count(*),'missing_sources',count(*) filter(where sources=0),'original_only',count(*) filter(where original_ref and not external_ref),'external_link',count(*) filter(where external_ref),'invalid_options_or_key',count(*) filter(where option_count<>4 or distinct_options<>4 or not valid_key),'empty_prompt_or_explanation',count(*) filter(where coalesce(btrim(prompt),'')='' or coalesce(btrim(explanation),'')='')) from question_checks),
 'lessons',(select jsonb_build_object('total',count(*),'missing_sources',count(*) filter(where sources=0),'missing_objective',count(*) filter(where objectives=0),'missing_exercise_or_example',count(*) filter(where jsonb_typeof(content->'exercise') is distinct from 'object' or jsonb_typeof(content->'example') is distinct from 'object'),'missing_title',count(*) filter(where coalesce(btrim(content->>'title'),'')='')) from lesson_checks),
 'mock_questions',(select jsonb_build_object('total',count(*),'invalid_options_or_keys',count(*) filter(where options<>4 or distinct_options<>4 or keys=0 or keys<>distinct_keys or not valid_keys),'empty_prompt_or_explanation',count(*) filter(where coalesce(btrim(q->>'prompt'),'')='' or coalesce(btrim(q->>'explanation'),'')='')) from mock_checks),
 'mock_subjects',(select jsonb_build_object('total',count(*),'missing_sources',count(*) filter(where jsonb_array_length(case when jsonb_typeof(content->'sources')='array' then content->'sources' else '[]'::jsonb end)=0)) from app_private.full_mock_subject_drafts),
 'reference_links',(select jsonb_build_object('occurrences',count(*),'distinct_document_urls',count(distinct split_part(url,'#',1)),'non_https',count(*) filter(where url not like 'https://%'),'manual_review_parameter',count(*) filter(where url ~* '(skipCopyright|skipWatermark|plan-du-site)')) from links)
) as content_quality_audit;
