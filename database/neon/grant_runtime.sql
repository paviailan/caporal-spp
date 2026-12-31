-- Candidate-only runtime privileges. Invoke with psql -v runtime_role=<dedicated non-owner LOGIN>.
-- No app_private DELETE, no user/account DELETE, no role or editorial content mutation.
-- The two catalog metadata-column grants permit PostgreSQL row locks for QCM issuance.
-- Administration must use a separate reviewed privileged path; do not broaden this role.
\set ON_ERROR_STOP on
begin;
grant usage on schema auth,app_private to :"runtime_role";
grant select on table "app_private"."active_content_beta_releases","app_private"."beta_mock_release_history","app_private"."candidate_annale_practice","app_private"."candidate_beta_mock_sessions","app_private"."candidate_diagnostic_answers","app_private"."candidate_diagnostic_responses","app_private"."candidate_diagnostic_sessions","app_private"."candidate_diagnostics","app_private"."candidate_full_mock_sessions","app_private"."candidate_oral_practice","app_private"."candidate_physical_agenda_revisions","app_private"."candidate_physical_measurements","app_private"."candidate_preparations","app_private"."candidate_profiles","app_private"."candidate_program_session_states","app_private"."candidate_programs","app_private"."candidate_timed_practice","app_private"."content_report_resolutions","app_private"."content_reports","app_private"."editorial_reviews","app_private"."exam_tracks","app_private"."full_mock_subject_drafts","app_private"."full_mock_subject_publications","app_private"."full_mock_subject_reviews","app_private"."full_mock_subject_withdrawals","app_private"."issued_questions","app_private"."learning_objectives","app_private"."lesson_reviews","app_private"."lesson_versions","app_private"."pedagogical_chapters","app_private"."pedagogical_domains","app_private"."practice_attempts","app_private"."practice_sessions","app_private"."question_editorial_events","app_private"."question_options","app_private"."question_report_events","app_private"."question_reports","app_private"."question_sources","app_private"."question_versions","app_private"."questions","app_private"."user_roles","auth"."account","auth"."session","auth"."user","auth"."verification" to :"runtime_role";
grant insert on table auth."user",auth.account,auth.session,auth.verification to :"runtime_role";
grant update ("updatedAt","name","image") on auth."user" to :"runtime_role";
grant update ("expiresAt","updatedAt","ipAddress","userAgent") on auth.session to :"runtime_role";
grant delete on auth.session to :"runtime_role";
grant insert on table app_private.candidate_annale_practice,app_private.candidate_beta_mock_sessions,app_private.candidate_diagnostic_answers,app_private.candidate_diagnostic_responses,app_private.candidate_diagnostic_sessions,app_private.candidate_diagnostics,app_private.candidate_full_mock_sessions,app_private.candidate_oral_practice,app_private.candidate_physical_agenda_revisions,app_private.candidate_physical_measurements,app_private.candidate_preparations,app_private.candidate_profiles,app_private.candidate_program_session_states,app_private.candidate_programs,app_private.candidate_timed_practice,app_private.content_reports,app_private.issued_questions,app_private.practice_attempts,app_private.practice_sessions,app_private.question_reports,app_private.question_report_events to :"runtime_role";
grant update (status,finished_at) on app_private.candidate_annale_practice to :"runtime_role";
grant update (answers,status,finished_at,result_snapshot) on app_private.candidate_beta_mock_sessions to :"runtime_role";
grant update (self_assessment_level,updated_at) on app_private.candidate_diagnostic_responses to :"runtime_role";
grant update (status,result_snapshot,completed_at) on app_private.candidate_diagnostic_sessions to :"runtime_role";
grant update (status,updated_at,completed_at) on app_private.candidate_diagnostics to :"runtime_role";
grant update (answers,status,finished_at,result_snapshot) on app_private.candidate_full_mock_sessions to :"runtime_role";
grant update (status,presentation_finished_at,finished_at,self_assessment,assessed_at) on app_private.candidate_oral_practice to :"runtime_role";
grant update (status,target_exam_date,weekly_availability,weekly_target_minutes,physical_preparation_enabled,version,updated_at) on app_private.candidate_preparations to :"runtime_role";
grant update (display_name,version,updated_at) on app_private.candidate_profiles to :"runtime_role";
grant update (status,actual_duration_minutes,completed_at,updated_at,version) on app_private.candidate_program_session_states to :"runtime_role";
grant update (status,approved_at,updated_at) on app_private.candidate_programs to :"runtime_role";
grant update (session_snapshot,status,result_snapshot) on app_private.candidate_timed_practice to :"runtime_role";
grant update (consumed_at) on app_private.issued_questions to :"runtime_role";
grant update (status,completed_at) on app_private.practice_sessions to :"runtime_role";
grant update (error_category) on app_private.practice_attempts to :"runtime_role";
grant update (label) on app_private.exam_tracks to :"runtime_role";
grant update (updated_at) on app_private.questions to :"runtime_role";
commit;
