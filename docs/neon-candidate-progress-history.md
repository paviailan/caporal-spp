# Candidate history and learning progress — stage 9E

## API additions

- `GET /api/practice-sessions?track=external-classic|external-spv`: returns up to 50 sessions owned by the authenticated candidate, newest first, with status, answer count, accuracy and latest activity.
- `GET /api/candidate/progress?track=external-classic|external-spv`: returns the existing deterministic `buildLearningProgress` assessment using candidate-owned PostgreSQL attempts and the matching pedagogical catalog.
- `POST /api/practice-sessions/:sessionId/complete`: closes an active session as completed.
- `POST /api/practice-sessions/:sessionId/abandon`: closes an active session as abandoned.

## Data and security

- Session list and progress queries are filtered by the server-derived Better Auth user ID.
- The repository joins attempts to their exact question version to recover difficulty and chapter metadata.
- Mastery calculations reuse the existing deterministic domain model and official-track pedagogical catalog; chapter importance comes from the maintained catalog, not client input.
- Closing a session is transactional and idempotent for repeated requests with the same terminal status. A different terminal status or an attempt to close another candidate's session is rejected.
- No new progress scores or thresholds are invented in the database; the existing mastery model remains the single source of calculation rules.

## Limitations

- An active session is not yet resumable at the exact last unanswered delivery after a browser refresh; there is no endpoint to retrieve a pending delivery.
- No cross-track combined dashboard, export, or administrative analytics.
- The UI displays aggregate progress and recent session history, but a full per-question history review is a later improvement.
- No remote Neon migration or production deployment.
