# Candidate QCM HTTP API — stage 9C

The candidate QCM service is exposed through Node.js, force-dynamic route handlers. Each handler loads the server-only Neon/Better Auth service lazily at request time.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/practice-sessions` | Start a session. Body: `{ "track": "external-classic" }` or `external-spv`. |
| POST | `/api/practice-sessions/:sessionId/questions/next` | Issue the next eligible question. Body may contain `domainId`, `chapterId`, and `difficulty`. |
| POST | `/api/practice-sessions/:sessionId/answers` | Submit `deliveryId`, `selectedOptionId`, `idempotencyKey`, and optional `errorCategory`. |
| POST | `/api/practice-sessions/:sessionId/questions/:deliveryId/reports` | Submit a report category, description, and optional suggested answer. |

## HTTP behavior

- Invalid JSON is rejected with HTTP 400 before the application service is called.
- The application service performs authentication, strict field validation, ownership checks and status mapping.
- Starting a QCM session requires an active candidate preparation; the requested track must exactly match that preparation. The repository enforces this inside the same PostgreSQL transaction before inserting a session.
- A pending delivery is returned only while its question remains published. If editorial status changes after delivery, the pending delivery is consumed and answer submission is rejected with a conflict.
- Route handlers never accept a candidate ID, role, answer key or explanation as trusted input.
- The question-delivery response contains only the prompt, options and non-sensitive pedagogical metadata.
- Answer corrections are returned only after the server has accepted and graded the answer.

## Security and deployment

All routes use Node.js runtime and force dynamic execution. They do not initialize Better Auth or require secrets during build-time route analysis. They are not active in production until the PR stack is reviewed/merged, Neon environment variables and schema are configured, and the application is deployed.
