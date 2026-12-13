import { describe, expect, it, vi } from "vitest";
import { createHyperdrivePgPool, type HyperdrivePgClientFactory } from "./hyperdrive-pg-pool";
import type { Client } from "pg";

const CONNECTION_STRING = "postgres://worker:secret@hyperdrive.example/db";

function fakeClient(connect: () => Promise<void> = async () => undefined) {
  return {
    connect: vi.fn(connect),
    end: vi.fn(async () => undefined),
    query: vi.fn(async () => ({ rows: [], rowCount: 0 })),
    on: vi.fn(),
    removeListener: vi.fn()
  } as unknown as Client;
}

describe("request-scoped Hyperdrive PostgreSQL adapter", () => {
  it("creates one client per request and reuses it across sequential pool acquisitions", async () => {
    const client = fakeClient();
    const factory = vi.fn<HyperdrivePgClientFactory>().mockReturnValue(client);
    const pool = createHyperdrivePgPool(CONNECTION_STRING, factory);

    const first = await pool.connect();
    first.release();
    const second = await pool.connect();

    expect(factory).toHaveBeenCalledOnce();
    expect(factory).toHaveBeenCalledWith(CONNECTION_STRING);
    expect(first).toBe(second);
    expect(client.connect).toHaveBeenCalledOnce();
    second.release();
  });

  it("serializes concurrent leases so transactions cannot share one session", async () => {
    const client = fakeClient();
    const pool = createHyperdrivePgPool(CONNECTION_STRING, () => client);

    const first = await pool.connect();
    let secondResolved = false;
    const secondPromise = pool.connect().then(connection => {
      secondResolved = true;
      return connection;
    });

    await Promise.resolve();
    expect(secondResolved).toBe(false);

    first.release();
    const second = await secondPromise;
    expect(second).toBe(first);
    second.release();
  });

  it("does not close the Worker client when a repository releases it", async () => {
    const client = fakeClient();
    const pool = createHyperdrivePgPool(CONNECTION_STRING, () => client);

    const acquired = await pool.connect();
    acquired.release();

    expect(client.end).not.toHaveBeenCalled();
  });

  it("closes a client whose initial connection fails and preserves the error", async () => {
    const failure = new Error("connection failed");
    const client = fakeClient(async () => { throw failure; });
    const pool = createHyperdrivePgPool(CONNECTION_STRING, () => client);

    await expect(pool.connect()).rejects.toBe(failure);
    expect(client.end).toHaveBeenCalledOnce();
  });

  it("rejects an empty Hyperdrive connection string", () => {
    expect(() => createHyperdrivePgPool(" ")).toThrow("Hyperdrive connection string is required");
  });
});
