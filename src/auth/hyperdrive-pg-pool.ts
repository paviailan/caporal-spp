import { Client } from "pg";
import type { Pool, PoolClient } from "pg";

export type HyperdrivePgClientFactory = (connectionString: string) => Client;

/**
 * Creates a Pool-compatible facade for Kysely and the existing repositories.
 *
 * A new node-postgres Client is opened for each connect() call. The returned
 * release() is deliberately a no-op: Cloudflare Workers owns the lifetime of
 * the edge connection and cleans it up when the current invocation ends.
 * Hyperdrive, not this adapter, pools origin connections across invocations.
 *
 * Never instantiate this adapter at module scope in a Worker. Construct it
 * inside the request-scoped runtime factory using that request's binding.
 */
export function createHyperdrivePgPool(
  connectionString: string,
  createClient: HyperdrivePgClientFactory = value => new Client({ connectionString: value })
): Pool {
  if (!connectionString.trim()) {
    throw new Error("Hyperdrive connection string is required");
  }

  return {
    // Kysely's PostgresDialect requires these pool-level members. The Worker
    // runtime owns each edge connection, so ending the facade is a no-op.
    options: {},
    async end(): Promise<void> {
      // Do not call client.end(): the invocation lifecycle cleans up clients.
    },
    async connect(): Promise<PoolClient> {
      const client = createClient(connectionString);
      try {
        await client.connect();
      } catch (error) {
        try {
          await client.end();
        } catch {
          // Preserve the original connection error.
        }
        throw error;
      }

      // Kysely and our repositories expect PoolClient.release(). In a Worker,
      // closing the socket here would fight the request-scoped lifecycle.
      return Object.assign(client, {
        release(): void {
          // Intentionally empty. Hyperdrive manages origin connection pooling.
        }
      }) as unknown as PoolClient;
    }
  } as unknown as Pool;
}
