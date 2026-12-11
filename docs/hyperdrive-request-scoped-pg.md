# Request-scoped PostgreSQL adapter for Cloudflare Hyperdrive

- Status: proof-of-concept component; not wired into application routes
- Runtime: Cloudflare Workers via OpenNext
- Driver: node-postgres (`pg`)

## Why this adapter exists

The current Node.js deployment uses a process-level `pg.Pool`. Cloudflare Workers has a different connection lifecycle: a database client must be created inside the current request/invocation, not kept in module-global state. Hyperdrive maintains the reusable pool of origin connections, so a new edge client per acquisition is the intended model.

## Adapter behavior

`createHyperdrivePgPool(connectionString)` returns a minimal Pool-compatible facade for the existing Kysely/Better Auth and repository contracts:

1. Each `connect()` creates a new `pg.Client` using the request's Hyperdrive connection string.
2. The client connects before it is returned.
3. The returned `release()` is a no-op. Cloudflare cleans up the edge connection when the invocation ends; Hyperdrive retains and reuses origin connections.
4. If the initial connection fails, the adapter attempts to close that failed client and rethrows the original error.
5. The adapter does not log or parse the connection string.

The facade is intentionally not a general-purpose Pool implementation. It only supplies the `connect()` operation used by the current Kysely dialect and repositories. Do not call `end()` on it or store it globally.

## Transaction compatibility

The candidate repository uses explicit short transactions and transaction-scoped advisory locks (`pg_advisory_xact_lock`). Hyperdrive uses transaction pooling and supports transaction-level advisory locks. Session-level state and session-level advisory locks must not be introduced.

Keep transactions short. Never perform network calls, expensive computation, or user interaction while a transaction is open.

## Not yet implemented

- The adapter is not yet wired to Better Auth, candidate routes, or editorial routes.
- No Cloudflare binding is declared; no Hyperdrive ID or secret is present.
- No Neon connection, staging database, Cloudflare account, migration, or deployment was used.
- End-to-end behavior of Better Auth/Kysely on Workers remains unverified.

## Required next steps

1. Add a request-scoped runtime factory that reads the OpenNext Cloudflare context for the current invocation.
2. Construct Better Auth and all candidate/editorial services from the same request-scoped adapter.
3. Refactor API handlers to obtain those services per request rather than importing module-level singleton services.
4. Preserve a Node.js local-development path for existing PostgreSQL integration tests.
5. Run unit, TypeScript, PostgreSQL integration, OpenNext build, and Worker runtime tests before adding any staging credentials.
