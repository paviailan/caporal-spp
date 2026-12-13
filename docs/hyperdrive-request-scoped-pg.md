# Request-scoped PostgreSQL adapter for Cloudflare Hyperdrive

- Status: application request-path integration implemented; proof of concept pending final CI validation
- Runtime: Cloudflare Workers via OpenNext
- Driver: node-postgres (`pg`)

## Why this adapter exists

The current Node.js path uses a process-level `pg.Pool`. Cloudflare Workers has a different connection lifecycle: a database client must be created inside the current request/invocation, not kept in module-global state. Hyperdrive maintains the reusable pool of origin connections, so a new edge client per acquisition is the intended model.

## Adapter behavior

`createHyperdrivePgPool(connectionString)` returns a minimal Pool-compatible facade for the current Kysely/Better Auth and repository contracts:

1. Each `connect()` creates a new `pg.Client` using the request's Hyperdrive connection string.
2. The client connects before it is returned.
3. The returned `release()` is a no-op. Cloudflare cleans up the edge connection when the invocation ends; Hyperdrive retains and reuses origin connections.
4. If the initial connection fails, the adapter attempts to close that failed client and rethrows the original error.
5. The adapter does not log or parse the connection string.

The facade is intentionally not a general-purpose Pool implementation. It only supplies the `connect()` operation used by the current Kysely dialect and repositories. Do not call `end()` on it or store it globally.

## Request-scoped service composition

`createRequestScopedServices` creates a fresh Better Auth instance, authenticator, candidate QCM service, editorial QCM/report service, and editorial administration service from the same injected pool.

`getRequestServices(request)` is now the common API boundary:

- In an OpenNext Worker request, it reads `HYPERDRIVE`, `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL` from the current Cloudflare context, then creates the request-scoped services.
- It passes the incoming request headers to Better Auth; no process-global auth instance or Hyperdrive pool is retained by the Cloudflare path.
- In the existing local Node.js path, it falls back only when OpenNext reports that its local development context has not been initialized. It then lazily imports the existing Neon/Node singleton services.
- Missing or invalid Cloudflare bindings are not treated as a reason to fall back to Node.js; they fail closed.

The auth route and all candidate/editorial API routes now resolve their service through this boundary. Route-level request validation and response contracts remain in place.

## Transaction compatibility

The candidate repository uses explicit short transactions and transaction-scoped advisory locks (`pg_advisory_xact_lock`). Hyperdrive uses transaction pooling and supports transaction-level advisory locks. Session-level state and session-level advisory locks must not be introduced.

Keep transactions short. Never perform network calls, expensive computation, or user interaction while a transaction is open.

## Current limitations

- No Cloudflare Hyperdrive binding is declared yet; no Hyperdrive ID or secret has been added.
- No Neon connection, staging database, Cloudflare account resource, migration, or deployment was used.
- OpenNext build and Wrangler dry-run passed on the service-factory commit before the API-route migration. The latest route-wiring commit still needs the full CI and Cloudflare workflows to pass.
- A successful build/dry-run does not prove a live Worker can connect to Hyperdrive or complete Better Auth sessions; that requires a configured non-production binding and runtime smoke test.

## Remaining steps

1. Complete CI, PostgreSQL integration, OpenNext build, and Wrangler dry-run on the latest route-wiring commit.
2. Configure a non-production Hyperdrive binding and Better Auth secrets in Cloudflare without exposing credentials in the repository.
3. Run Worker-level smoke tests for auth session creation/validation, candidate QCM transactions, editorial authorization, and error handling.
4. Only after those checks pass, prepare a separate production rollout plan. No merge or deployment is implied by this proof of concept.
