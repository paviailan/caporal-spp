-- Fix the current-version check so first question + version can be inserted
-- atomically in one transaction. Validation runs at commit, after version rows exist.

drop trigger if exists questions_current_version_is_latest on public.questions;

create constraint trigger questions_current_version_is_latest
after insert or update on public.questions
deferrable initially deferred
for each row execute function public.assert_question_current_version();
