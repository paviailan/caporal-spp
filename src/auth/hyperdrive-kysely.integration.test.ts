import { describe, expect, it, vi } from "vitest";
import { Kysely, PostgresDialect, sql } from "kysely";
import type { Pool } from "pg";
import { createHyperdrivePgPool, type HyperdrivePgClientFactory } from "./hyperdrive-pg-pool";
import type { Client } from "pg";

const CONNECTION_STRING = "postgres://worker:secret@hyperdrive.example/db";

function fakeClient() {
  return {
    connect: vi.fn(async () => undefined),
    end: vi.fn(async () => undefined),
    query: vi.fn(async () => ({ rows: [{ value: 1 }], rowCount: 1 })),
    on: vi.fn(),
    removeListener: vi.fn()
  } as unknown as Client;
}

describe("Hyperdrive pool with Kysely PostgresDialect", () => {
  it("executes a query through PostgresDialect and destroys Kysely without closing the Worker client", async () => {
    const client = fakeClient();
    const factory = vi.fn<HyperdrivePgClientFactory>().mockReturnValue(client);
    const pool = createHyperdrivePgPool(CONNECTION_STRING, factory);

    const db = new Kysely<{ value: number }>({
      dialect: new PostgresDialect({ pool: pool as Pool })
    });

    const result = await sql<{ value: number }>`select 1 as value`.execute(db);

    expect(result.rows).toEqual([{ value: 1 }]);
    expect(factory).toHaveBeenCalledOnce();
    expect(client.connect).toHaveBeenCalledOnce();
    expect(client.query).toHaveBeenCalledOnce();

    await db.destroy();

    expect(client.end).not.toHaveBeenCalled();
  });
});
