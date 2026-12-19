-- Candidate-facing clients must not read editorial catalog rows directly.
-- The application server uses a server-only service credential after checking
-- the authenticated user and session; no client JWT receives these grants.

revoke all on public.pedagogical_domains,
  public.pedagogical_chapters,
  public.learning_objectives,
  public.questions
from anon, authenticated;
