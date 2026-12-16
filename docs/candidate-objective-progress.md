# Candidate progress by learning objective

## Purpose

The candidate progress response exposes an objective-level view in addition to the existing chapter-level assessment. It is intended to help a candidate identify what to practise next, not to certify competence or predict exam success.

## Data source

- Practice answers are loaded only for the authenticated candidate and the active exam track requested by the server.
- Each attempt is joined to the exact question record and its issued question version.
- The objective identifier comes from the question's editorially assigned `learning_objective_id`.
- Objective titles and chapter relationships come from the versioned pedagogical catalogue in `src/planning/catalog.ts`.
- Invalidated and technical-interruption attempts are excluded from objective statistics, consistently with the chapter-level progress calculation.
- Historical attempts remain in the answer history; the objective roll-up uses the objective assignment attached to the question record.

## Indicators

Each objective reports its answer count, distinct question count, accuracy, last practice date, evidence confidence and a practice status.

The current internal product rules are:

- **Not evaluated:** no valid answers for the objective.
- **Needs work:** at least two valid answers and accuracy below 60%.
- **Consolidated:** at least five valid answers, four distinct questions, two distinct sessions and accuracy of at least 80%.
- **Developing:** any other objective with at least one valid answer.

Evidence confidence is low by default, medium from three answers on three distinct questions, and high from six answers on five distinct questions and two sessions.

These are provisional product thresholds. They are not regulatory requirements, validated psychometric cut-offs, or a substitute for expert review. In particular, a high percentage on a small or repetitive question sample must not be presented as proof of mastery.

## Security and integrity

The API derives the candidate identity from the server session. It does not accept a candidate identifier from the client. The query filters by candidate and track. The candidate UI receives aggregate objective evidence and does not receive answer keys or editorial-only fields.

Changes to the objective catalogue or question assignments should be reviewed as editorial changes. A question with a missing or inconsistent objective assignment should be corrected in the editorial workflow rather than silently attributed to another objective.
