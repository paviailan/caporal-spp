# Request-scoped PostgreSQL adapter for Cloudflare Hyperdrive

- Status: request-scoped integration and tests implemented; latest full CI/Cloudflare validation is tracked in PR #32
- Runtime: Cloudflare Workers via OpenNext
- Driver: node-postgres (`pg`)

## Why this adapter exists

The current Node.js path uses a process-level `pg.Pool`. Cloudflare Workers has a different connection lifecycle: a database client must be created inside the current request/invocation, not kept in module-global state. Hyperdrive maintains the reusable pool of origin connections, so one edge client per incoming request is the intended model.

## Adapter behavior

`createHyperdrivePgPool(connectionString)` returns a minimal Pool-compatible facade for the current Kysely/Better Auth and repository contracts:

1. The request-scoped facade lazily creates one `pg.Client` using the request's Hyperdrive connection string.
2. The client connects before it is returned and is reused for subsequent sequential `connect()` acquisitions in the same HTTP request.
3. `release()` releases an exclusive lease for the next operation but does not close the socket. A FIFO lease queue prevents concurrent transactions from sharing the same PostgreSQL session.
4. If the initial connection fails, the adapter attempts to close that failed client and rethrows the original error. If a connected client later emits an error, the next acquisition replaces it.
5. The adapter does not log or parse the connection string. The facade is created inside the request runtime and is never retained globally.

The facade is intentionally not a general-purpose Pool implementation. It supplies the `connect()`, `end()` and `options` members required by Kysely's PostgreSQL dialect; `end()` is intentionally a no-op because the Worker invocation owns socket cleanup. It serializes database leases within one request, so avoid launching independent concurrent transactions from the same route. Do not call `end()` on it or store it globally.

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

## Hyperdrive query caching policy

The application's single `HYPERDRIVE` binding must have query caching **disabled**. Hyperdrive enables caching by default (60-second `max_age` plus a 15-second stale-while-revalidate window), and it does not invalidate cached reads after writes. That is not acceptable for Better Auth sessions, editorial permissions, role revocation, candidate progress, or read-after-write workflows.

Create or update the staging binding with caching disabled:

```bash
npx wrangler hyperdrive create caporal-spp-staging --connection-string="<STAGING_DATABASE_URL>" --binding=HYPERDRIVE --caching-disabled
```

If it already exists, disable caching on that Hyperdrive resource before binding it to the Worker. Keep caching disabled for the eventual production application binding as well. If a future public catalogue or other explicitly stale-tolerant read path needs caching, introduce a separate cache-enabled binding and a separate request-scoped client/repository for that data only; never route auth/session/permission reads through it.

Official reference: https://developers.cloudflare.com/hyperdrive/concepts/query-caching/

## Non-production Cloudflare setup (not yet executed)

Once a dedicated non-production PostgreSQL database and Cloudflare account are ready, use Neon's **direct** connection URL (disable the connection-pooling option in Neon Connection Details). Hyperdrive supplies the pooling layer, so do not give it a Neon pooled URL. Use the native `pg` driver rather than Neon's serverless driver for this Worker path.

1. Authenticate with Wrangler: `npx wrangler login`.
2. Create a dedicated least-privilege database user for the staging application. Do not reuse a production owner/superuser credential.
3. Create a Hyperdrive resource from the staging database connection string: `npx wrangler hyperdrive create caporal-spp-staging --connection-string="<STAGING_DATABASE_URL>" --binding=HYPERDRIVE --caching-disabled`.
4. Copy the returned resource ID into the `hyperdrive` array in `wrangler.jsonc`:

   ```jsonc
   "hyperdrive": [
     { "binding": "HYPERDRIVE", "id": "<RETURNED_HYPERDRIVE_ID>" }
   ]
   ```

5. Set the Better Auth secret outside source control: `npx wrangler secret put BETTER_AUTH_SECRET`. Use a unique random value of at least 32 characters.
6. Configure `BETTER_AUTH_URL` as a non-secret Worker variable for the staging origin (or a secret if operational policy requires it). It must be an absolute HTTPS URL.
7. For local `wrangler dev`, use a dedicated local/staging database connection through `localConnectionString` or `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`; never point local tests at production.
8. Run the Worker locally or in a dedicated staging environment and execute the smoke tests below before considering any production binding.

Do not commit database URLs, Hyperdrive connection strings, Better Auth secrets, or `.dev.vars` files. Do not place a made-up Hyperdrive ID in the repository; the ID must come from the created Cloudflare resource.

## Current limitations

- No Cloudflare Hyperdrive binding is declared yet; no Hyperdrive ID or secret has been added.
- No Neon connection, staging database, Cloudflare account resource, migration, or deployment was used.
- The current validation state is maintained in [PR #32](https://github.com/paviailan/caporal-spp/pull/32); a successful build/dry-run does not prove a live Worker can connect to Hyperdrive or complete Better Auth sessions.
- A successful build/dry-run does not prove a live Worker can connect to Hyperdrive or complete Better Auth sessions; that requires a configured non-production binding and runtime smoke test.

## Remaining steps

1. Configure a non-production Hyperdrive binding and Better Auth secrets in Cloudflare without exposing credentials in the repository.
2. Run Worker-level smoke tests for auth session creation/validation, candidate QCM transactions, editorial authorization, and error handling.
3. Only after those checks pass, prepare a separate production rollout plan. No merge or deployment is implied by this proof of concept.

Cloudflare's current guidance recommends creating one `pg.Client` per Worker invocation and relying on Hyperdrive to pool origin connections. The adapter follows that lifecycle; no global client or `pg.Pool` is retained. See the [node-postgres Hyperdrive example](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/node-postgres/) and [connection lifecycle](https://developers.cloudflare.com/hyperdrive/concepts/connection-lifecycle/).
