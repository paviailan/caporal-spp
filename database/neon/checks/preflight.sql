-- Read-only schema inspection. Run in the Neon SQL editor for the correct database.
-- Returns only metadata (no usernames, secrets, personal data or table rows).
-- The app's Better Auth config targets schema auth with UUID identity and camelCase fields.
with expected_auth(table_name, column_name, expected_type) as (
  values
    ('user','id','uuid'), ('user','name','text'), ('user','email','text'),
    ('user','emailVerified','boolean'), ('user','image','text'),
    ('user','createdAt','timestamp'), ('user','updatedAt','timestamp'),
    ('session','id','uuid'), ('session','userId','uuid'), ('session','token','text'),
    ('session','expiresAt','timestamp'), ('session','createdAt','timestamp'), ('session','updatedAt','timestamp'),
    ('session','ipAddress','text'), ('session','userAgent','text'),
    ('account','id','uuid'), ('account','accountId','text'), ('account','providerId','text'), ('account','userId','uuid'),
    ('account','accessToken','text'), ('account','refreshToken','text'), ('account','idToken','text'),
    ('account','accessTokenExpiresAt','timestamp'), ('account','refreshTokenExpiresAt','timestamp'),
    ('account','scope','text'), ('account','password','text'), ('account','createdAt','timestamp'), ('account','updatedAt','timestamp'),
    ('verification','id','uuid'), ('verification','identifier','text'), ('verification','value','text'),
    ('verification','expiresAt','timestamp'), ('verification','createdAt','timestamp'), ('verification','updatedAt','timestamp')
), auth_checks as (
  select 'auth.' || e.table_name || '.' || e.column_name as item,
    case
      when a.column_name is null then 'MISSING'
      when e.expected_type = 'timestamp' and a.data_type in ('timestamp with time zone','timestamp without time zone') then 'OK'
      when e.expected_type = 'text' and a.data_type in ('text','character varying') then 'OK'
      when a.udt_name = e.expected_type then 'OK'
      else 'TYPE_MISMATCH'
    end as status,
    coalesce(a.data_type, 'expected: ' || e.expected_type) as detail
  from expected_auth e
  left join information_schema.columns a on a.table_schema = 'auth' and a.table_name = e.table_name and a.column_name = e.column_name
), app_tables(table_name) as (
  values ('user_roles'), ('exam_tracks'), ('pedagogical_domains'), ('pedagogical_chapters'), ('learning_objectives'),
  ('questions'), ('question_versions'), ('question_options'), ('question_sources'), ('editorial_reviews'),
  ('question_reports'), ('question_report_events'), ('practice_sessions'), ('issued_questions'), ('practice_attempts'),
  ('question_editorial_events'), ('candidate_profiles'), ('candidate_preparations'), ('candidate_diagnostics'),
  ('candidate_diagnostic_responses'), ('candidate_programs'), ('candidate_program_session_states'),
  ('candidate_diagnostic_sessions'), ('candidate_diagnostic_answers')
), app_checks as (
  select 'app_private.' || e.table_name as item,
    case when a.table_name is null then 'MISSING' else 'OK' end as status,
    'table' as detail
  from app_tables e
  left join information_schema.tables a on a.table_schema = 'app_private' and a.table_name = e.table_name
), diagnostic_columns(column_name, expected_type) as (
  values ('preparation_id','uuid'), ('catalog_version','text')
), diagnostic_checks as (
  select 'app_private.candidate_diagnostic_sessions.' || e.column_name as item,
    case when a.column_name is null then 'MISSING'
         when a.udt_name = e.expected_type then 'OK' else 'TYPE_MISMATCH' end as status,
    coalesce(a.data_type, 'expected: ' || e.expected_type) as detail
  from diagnostic_columns e
  left join information_schema.columns a on a.table_schema = 'app_private'
      and a.table_name = 'candidate_diagnostic_sessions' and a.column_name = e.column_name
)
select * from auth_checks
union all select * from app_checks
union all select * from diagnostic_checks
order by status desc, item;
