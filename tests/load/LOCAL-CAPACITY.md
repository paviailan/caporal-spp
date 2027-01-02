# Bounded local-only candidate capacity smoke

Draft branch only; not a production or Vercel deployment. This exercise runs the Next.js production build with a disposable Postgres 16 service and the source-controlled migrations plus full Better Auth bootstrap. A temporary runner-only strict connection adapter permits precisely the loopback fixture URL; the committed production environment guards are not changed. The candidate runtime uses the existing restricted grants. Neither a Neon branch nor any real data, credentials, or remote HTTP target is used.

Three distinct synthetic accounts are created via the real signup/signin/onboarding routes, then practice journeys run in stages of 1, 2 and 3 concurrent candidates (six journeys). Both progress requests explicitly specify track; session creation specifies track, question issuance uses the accepted domain/chapter filters. The exercise verifies actual persisted attempt/session counts. All requests are bounded, use manual redirects, time out after 15 seconds and halt globally at first HTTP 429 or unexpected status, without retries. Logs contain response codes, timings, counts, no cookie/personal data.

This is a low-volume local functional concurrency smoke, not a hosted performance benchmark; it cannot establish Vercel/Neon capacity, sustained demand or 500 simultaneous users. It must not be pointed at production or deployed.
