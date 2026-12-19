# Cloudflare hosting compatibility assessment

- Date: 2026-12-19 (review updated)
- Status: technical assessment; no hosting adapter installed
- Related decision: `architecture-capacity-500-candidates.md`

## Executive decision

Use OpenNext Cloudflare as the first proof-of-concept path for the existing application. Do not migrate to vinext at this stage.

## Version compatibility

The repository currently declares Next.js 15.5.29, React 19.1.2, Better Auth 1.7.30, and pg 8.23.1.

The current OpenNext Cloudflare package metadata (version 1.20.20 at the time of review) declares the Next.js peer range `>=15.5.29 <16 || >=16.4.5`. This explicitly includes the repository's Next.js 15.5.29. The OpenNext Cloudflare documentation also supports the latest minor line of Next.js 15 and the Node.js runtime.

OpenNext Cloudflare 1.21.1 was released on 2026-12-16, after the 1.20.20 metadata snapshot reviewed on 2026-12-11. Before starting the proof of concept, re-check the peer dependency range and known issues for the exact adapter version selected; do not assume the 1.20.20 range is unchanged.

vinext is not the selected path. Its current README states that it targets Next.js 16.x and requires React 19.3.1 or later (plus Vite 8 and the React Server Components plugin for App Router). The existing application is on Next.js 15.5.29 and React 19.1.2. Moving to vinext would therefore introduce a framework/runtime upgrade before proving hosting compatibility. Its README also documents remaining compatibility gaps and describes the project as under active development.

## Authentication and database compatibility

Better Auth's Cloudflare guide identifies `node:crypto` and `AsyncLocalStorage` as required Node.js APIs. Cloudflare Workers provides Node.js compatibility; current compatibility dates on or after 2026-08-04 enable Node.js compatibility APIs by default. This is a prerequisite to verify in the generated Worker runtime, not proof that every dependency path works unchanged.

Cloudflare Hyperdrive officially supports node-postgres (`pg`) from version 8.16.3, requiring Node.js compatibility. The repository's pg 8.23.1 satisfies the documented minimum.

Hyperdrive uses transaction pooling. Do not introduce session-level advisory locks or assume session state persists across queries. Review transaction boundaries and prepared-statement usage in the repository before enabling Hyperdrive.

## Required application adaptation before a deployable preview

The current server-only auth module creates a process-level `pg.Pool` from `DATABASE_URL` with a maximum of five connections. That design must not simply be pointed at Neon from a Worker. A Cloudflare-specific database adapter must obtain the Hyperdrive binding from the request/runtime context, construct a compatible pool/client using the Hyperdrive connection string, and respect Worker isolate and connection lifecycle guidance.

Better Auth and the editorial/candidate repositories currently share `authPool`. Preserve this shared transaction boundary: Better Auth session identity, role lookup, and editorial/candidate data operations must use the same compatible database connection strategy. Do not split authentication and authorization across inconsistent pools or credentials.

Runtime secrets must be configured as Worker secrets/bindings, never committed. `DIRECT_URL` remains outside the Worker runtime and is reserved for controlled migration tooling. Preview must use a separate Neon branch/database and isolated Better Auth secret; it must never point to production data.

## Proof-of-concept sequence

1. Add OpenNext and Wrangler configuration on a dedicated branch only; retain the normal Next.js scripts.
2. Run the existing dependency audit, unit tests, TypeScript check, PostgreSQL integration tests, and standard Next.js production build.
3. Run the OpenNext Cloudflare build and local Worker preview without any real Neon credentials. This validates bundling/runtime compatibility only.
4. Add a request-scoped Hyperdrive database factory and adapt Better Auth plus both Neon services to use it safely.
5. Add isolated staging credentials and a separate Neon staging branch/database; verify signup, login, session retrieval, logout, candidate QCM, candidate ownership isolation, editorial RBAC, reports, correction, and publication workflow.
6. Run security and load tests against synthetic data before considering a public preview.
7. Deploy only to a non-production Cloudflare preview after the user explicitly approves account connection and deployment. No production deployment or paid-plan activation without separate approval.

## Known constraints and open verification

- The Cloudflare OpenNext adapter does not support Node.js middleware; inspect the application for middleware usage before relying on that feature.
- Worker bundle size limits must be checked after the OpenNext build.
- Better Auth Node.js compatibility must be tested end-to-end in the Worker runtime; API compatibility alone is insufficient.
- Hyperdrive connection limits and Neon compute/connection limits must be measured together.
- OpenNext's documented support for Next.js 15.5.29 is a peer-version compatibility statement, not an end-to-end guarantee for this application's exact dependency graph.
- No dependencies, lockfile, source code, environment variables, Neon database, Cloudflare account, or deployment were changed by this assessment.

## References reviewed

- OpenNext Cloudflare documentation: https://opennext.js.org/cloudflare
- OpenNext Cloudflare package metadata: https://github.com/opennextjs/opennextjs-cloudflare/tree/main/packages/cloudflare
- Cloudflare Workers Next.js deployment guidance: https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/
- Cloudflare Hyperdrive PostgreSQL driver guidance: https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/
- Better Auth Cloudflare guide: https://better-auth.com/docs/guides/cloudflare
- Cloudflare Node.js compatibility: https://developers.cloudflare.com/workers/runtime-apis/nodejs/
- Cloudflare Workers pricing and included usage: https://developers.cloudflare.com/workers/platform/pricing/
- OpenNext Cloudflare releases: https://github.com/opennextjs/opennextjs-cloudflare/releases
- vinext project compatibility and requirements: https://github.com/cloudflare/vinext
