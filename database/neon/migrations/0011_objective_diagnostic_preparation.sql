-- Bind new objective diagnostic sessions to the exact candidate preparation and
-- catalogue used to select their questions. Legacy sessions are deliberately not
-- guessed or backfilled; they remain readable but must not drive a new plan.
alter table app_private.candidate_diagnostic_sessions
  add column preparation_id uuid,
  add column catalog_version text,
  add constraint candidate_diagnostic_preparation_catalog_consistency check (
    (preparation_id is null and catalog_version is null)
    or (preparation_id is not null and catalog_version is not null
      and char_length(btrim(catalog_version)) between 1 and 40)
  ),
  add constraint candidate_objective_diagnostic_preparation_fk
    foreign key (preparation_id, candidate_id, track_id)
    references app_private.candidate_preparations(id, candidate_id, track) on delete cascade;

create index candidate_objective_diagnostic_preparation_completed_idx
  on app_private.candidate_diagnostic_sessions(candidate_id, preparation_id, track_id, catalog_version, completed_at desc)
  where status = 'completed' and preparation_id is not null;
