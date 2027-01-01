# Content quality and capacity checks — 1 January 2027

## Scope and reproducibility

This audit used the isolated rehearsal database (synthetic accounts only), which had the same editorial corpus as the official beta at release. The SQL in `database/neon/checks/content_quality_audit.sql` is read-only and returns only aggregate catalogue, source and structural checks. It does not expose candidate records, question prompts, alternatives or answer keys. It neither credits answers nor creates editorial reviews.

## Findings

| Check | Result |
|---|---:|
| QCM current versions | 156 |
| QCM without attribution | 0 |
| Original reading/math QCM (original attribution, no external URL) | 74 |
| QCM with external links | 82 |
| Invalid QCM option count, duplicate text or missing key | 0 |
| QCM empty prompt or explanation | 0 |
| Fiches | 62 |
| Missing fiche sources, objective IDs, example or exercise objects | 0 |
| Mock exam subjects / questions | 2 / 124 |
| Mock invalid key/option structure or missing prompt/explanation | 0 |
| Mock subjects without source references | 0 |
| URLs attached to QCM/lessons/mock subjects | 280 occurrences, 44 distinct document URLs |
| Non-HTTPS references | 0 |

Objective coverage: classic 55/55 in the normal question bank; SPV 15/91 in the normal bank, 91/91 including the explicitly provisional beta (76 objectives still rely on provisional questions). Do not advertise a fully validated SPV objective diagnostic. Human expertly qualified examination of operational/medical content and correct answers remains necessary; structural validity is not factual correctness.

Reference access: a bounded HTTP HEAD probe on the 44 document URLs returned 5 HTTP 200, 34 HTTP 403, 4 HTTP 503 and one withheld for manual review (copyright/watermark parameters). None returned 404/410, and blocked/temporarily unavailable responses do not prove a broken reference. The Ministry's [current PSE reference index](https://www.securite-civile.interieur.gouv.fr/documentation/secourisme-et-associations/secourisme-references-techniques-nationales.html) confirms the July 2026 edition; its [doctrine index](https://www.securite-civile.interieur.gouv.fr/documentation/doctrines-et-techniques-professionnelles/sapeurs-pompiers-guide-de-doctrine-operationnelle.html) remains available. The [ENSOSP catalogue entry](https://pnrs.ensosp.fr/Default/doc/SYRACUSE/96514/~~/plan-du-site.aspx) is the intended resource despite its unusual route. Three citations using a direct PEX download with `skipCopyright`/`skipWatermark` parameters retain title and page but are no longer clickable in the candidate UI pending verification of an ordinary catalogue link. Do not silently rewrite versioned editorial sources or infer expert approval. The remaining links need ordinary-user access and underlying content checks before commercial release.

## Capacity

The isolated HTTPS smoke test created and onboarded 9 synthetic candidates. The 10th signup returned HTTP 429; the test stopped, no concurrent candidate load was completed, no real data touched, and synthetic sessions expired. No attempt to circumvent rate limiting. This is a signup burst finding, not evidence that the site cannot serve 500 registered candidates. The standard provisioning script now aborts all workers on throttling, checks actual onboarding, retains completed synthetic cookies in a private partial file and does not seed or write a full test file when incomplete.

A separate reproducible **offline** test generates 500 independent plans (250 by track) with varying deadlines, availability, weekly budgets and self-assessment, checking track/chapter isolation, unique session IDs, daily and weekly budget, and no session after the exam deadline. It does not simulate HTTP, database connections or concurrent users. Run `npx vitest run src/planning/candidate-capacity-simulation.test.ts --reporter=verbose --silent=false` to obtain local timings; do not compare this latency to production API latency. Real concurrency tests remain necessary with a paced provisioning run, starting small and stopping on rate limits or service errors.

## Official 2027 calendar

The [official order of 28 April 2026](https://www.legifrance.gouv.fr/jorf/id/JORFARTI000053980991), article 1, schedules the first external Caporal SPP exam for 25 November 2027. The [Ministry calendar](https://www.securite-civile.interieur.gouv.fr/sengager/devenir-sapeur-pompier-professionnel/calendrier-des-concours-et-examens-professionnels-de-sapeurs-pompiers) confirms this date for both tracks and lists organizer-specific pre-registration periods, including 5 January to 10 February for SDIS 13, 35, 57 and SDMIS. The application displays the source-backed date and offers it as an optional program/onboarding date (explicit user selection only). No existing preparation or approved plan is modified. No deadline is a guarantee of acceptance; candidates must consult their organizer's own notice. The early registration message and date suggestion expire automatically.
