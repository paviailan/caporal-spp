import { Client } from "pg";
import type { Pool, PoolClient } from "pg";

export type HyperdrivePgClientFactory = (connectionString: string) => Client;

/**
 * Creates a request-scoped Pool-compatible facade for Kysely and repositories.
 *
 * The facade owns one pg.Client for the lifetime of the incoming Worker request.
 * pool.connect() leases that client exclusively; release() unlocks it for the
 * next sequential database operation but deliberately does not close the socket.
 * Cloudflare cleans up the edge connection at the end of the invocation while
 * Hyperdrive retains and reuses its origin connection pool.
 *
 * A small FIFO lease queue prevents two transactions in the same request from
 * accidentally sharing one PostgreSQL session at the same time. This is not a
 * general-purpose Pool and must never be stored at module scope.
 */
export function createHyperdrivePgPool(
  connectionString: string,
  createClient: HyperdrivePgClientFactory = value => new Client({ connectionString: value })
): Pool {
  if (!connectionString.trim()) {
    throw new Error("Hyperdrive connection string is required");
  }

  let client: Client | undefined;
  let clientFailure: Error | undefined;
  let leaseTail: Promise<void> = Promise.resolve();

  async function getConnectedClient(): Promise<Client> {
    if (client && !clientFailure) return client;

    if (client) {
      const failedClient = client;
      client = undefined;
      clientFailure = undefined;
      try {
        await failedClient.end();
      } catch {
        // The socket may already have been dropped; replace the client regardless.
      }
    }

    const nextClient = createClient(connectionString);
    client = nextClient;
    nextClient.on("error", (error: Error) => {
      if (client === nextClient) clientFailure = error;
    });

    try {
      await nextClient.connect();
      return nextClient;
    } catch (error) {
      if (client === nextClient) {
        client = undefined;
        clientFailure = undefined;
      }
      try {
        await nextClient.end();
      } catch {
        // Preserve the original connection error.
      }
      throw error;
    }
  }

  return {
    options: {},
    async end(): Promise<void> {
      // The Worker invocation owns the socket lifecycle; Kysely may call
      // pool.end() during destroy, but it must not close a live request client.
    },
    async connect(): Promise<PoolClient> {
      let releaseLease!: () => void;
      const previousLease = leaseTail;
      leaseTail = new Promise<void>(resolve => {
        releaseLease = resolve;
      });
      await previousLease;

      try {
        const connectedClient = await getConnectedClient();
        let released = false;
        return new Proxy(connectedClient, {
          get(target, property) {
            if (property === "release") {
              return () => {
                if (released) return;
                released = true;
                releaseLease();
              };
            }
            const value = Reflect.get(target, property, target);
            return typeof value === "function" ? value.bind(target) : value;
          }
        }) as unknown as PoolClient;
      } catch (error) {
        releaseLease();
        throw error;
      }
    }
  } as unknown as Pool;
}
