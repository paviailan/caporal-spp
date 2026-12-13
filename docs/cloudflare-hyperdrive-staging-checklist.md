# Cloudflare Hyperdrive — staging provisioning checklist

This guide is the next operational step after PR #32. It deliberately does not create resources, add placeholders to `wrangler.jsonc`, or store credentials in Git.

## Preconditions

- Use a dedicated **non-production Neon database** and a dedicated database role for the staging Worker.
- In Neon Connection Details, select the `psql` connection format and turn **connection pooling off** before copying the URL. Hyperdrive must connect to Neon's direct endpoint; do not give Hyperdrive Neon's pooled endpoint because Hyperdrive supplies the pooling layer.
- Do not point the staging Hyperdrive configuration at production data.
- Restrict the role to the schemas and operations required by the Caporal SPP application.
- Keep the Neon connection string, Hyperdrive ID, and Better Auth secret out of source control and chat.

## 1. Create a staging Hyperdrive configuration

In the Cloudflare dashboard:

1. Open **Workers & Pages → Hyperdrive**.
2. Create a configuration named `caporal-spp-staging`.
3. Select PostgreSQL and enter the connection details for the dedicated staging database.
4. Disable query caching on this configuration. The application reads sessions, roles, permissions and candidate progress; stale cached reads are not acceptable.
5. Save the configuration and copy its generated ID.

Cloudflare verifies the origin connection when creating the configuration. If this fails, resolve the database network/credential issue before proceeding.

Use the native `pg` driver through Hyperdrive. Do not use Neon's serverless driver for this Worker path; Cloudflare recommends `pg` or Postgres.js with Hyperdrive.

Alternatively, Cloudflare documents the Wrangler command:

```bash
npx wrangler hyperdrive create caporal-spp-staging --connection-string="<STAGING_DATABASE_URL>" --binding=HYPERDRIVE --caching-disabled
```

Prefer the dashboard if you do not have a safe local secret-input workflow; never commit the connection string or put it in a checked-in shell script.

Hyperdrive caches eligible reads by default (60 seconds plus up to 15 seconds of stale-while-revalidate) and does not invalidate them after writes. Keep this application binding cache-disabled. See https://developers.cloudflare.com/hyperdrive/concepts/query-caching/.

## 2. Add the binding only after the real ID exists

The current `wrangler.jsonc` already sets `compatibility_flags: ["nodejs_compat"]`, which is required for the `pg` driver. The compatibility date is also current.

Once the staging ID has been created, add the following binding to the staging Worker configuration (replace the placeholder locally; do not commit an unresolved placeholder):

```jsonc
{
  "hyperdrive": [
    {
      "binding": "HYPERDRIVE",
      "id": "<REAL_STAGING_HYPERDRIVE_ID>"
    }
  ]
}
```

For a separate Wrangler environment, define the binding under that environment's `env.<name>.hyperdrive` section and deploy/test that environment explicitly. Do not bind staging to the production Hyperdrive ID.

## 3. Configure Better Auth runtime values

Set the Better Auth secret in the staging Worker secret store, not in `wrangler.jsonc`:

```bash
npx wrangler secret put BETTER_AUTH_SECRET --env staging
```

Use a newly generated random secret of at least 32 characters. Do not reuse local, preview, or production secrets.

Set `BETTER_AUTH_URL` to the final HTTPS origin of the staging Worker. It is configuration rather than a password, but it should still be configured per environment and must not point at production.

## 4. Validate before any rollout

After the binding and secrets are configured:

1. Run Wrangler validation/build for the staging environment.
2. Deploy only to the dedicated staging Worker, never production.
3. Verify Better Auth sign-up/sign-in and session retrieval with a disposable test account.
4. Verify an unauthenticated candidate request is rejected and an authenticated candidate request can read progress.
5. Verify editorial endpoints reject a candidate role and allow only a seeded authorized editorial role.
6. Exercise a short candidate QCM transaction and an editorial read/write transaction.
7. Confirm a missing/invalid Hyperdrive binding fails closed; it must not silently switch to a Node/Neon singleton.
8. Inspect Cloudflare Worker logs and Hyperdrive metrics for connection errors and unexpected retries.

Do not run destructive migrations or seed real candidate data during these smoke tests. Use synthetic records and remove them after validation.

## 5. Release gate

Production is still blocked until all of the following are true:

- Staging Worker smoke tests pass.
- Database permissions and editorial role checks are verified.
- Session cookies and Better Auth URL behavior are verified on the real staging origin.
- A rollback plan and production-specific Hyperdrive binding/secrets are reviewed.

PR #32 remains draft and unmerged. This checklist does not authorize or perform a deployment.

## Official references

- Cloudflare Hyperdrive setup: https://developers.cloudflare.com/hyperdrive/get-started/
- Hyperdrive local development: https://developers.cloudflare.com/hyperdrive/configuration/local-development/
- Hyperdrive credentials: https://developers.cloudflare.com/hyperdrive/configuration/rotate-credentials/
