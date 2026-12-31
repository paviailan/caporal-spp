-- psql -v feedback_role=<dedicated non-owner LOGIN> -f database/neon/grant_feedback_runtime.sql
-- Separate role for moderation ONLY. Do not assign to candidate runtime or role owner.
\set ON_ERROR_STOP on
begin;
grant usage on schema app_private to :"feedback_role";
grant execute on function app_private.feedback_admin_queue(text,text,integer),app_private.feedback_admin_resolve(text,text,uuid,text) to :"feedback_role";
commit;
