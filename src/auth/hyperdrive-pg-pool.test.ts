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
  it("creates and connects a fresh pg client for every pool acquisition", async () => {
    const clients = [fakeClient(), fakeClient()];
    const factory = vi.fn<HyperdrivePgClientFactory>()
      .mockReturnValueOnce(clients[0])
      .mockReturnValueOnce(clients[1]);
    const pool = createHyperdrivePgPool(CONNECTION_STRING, factory);

    const first = await pool.connect();
    const second = await pool.connect();

    expect(factory).toHaveBeenNthCalledWith(1, CONNECTION_STRING);
    expect(factory).toHaveBeenNthCalledWith(2, CONNECTION_STRING);
    expect(first).not.toBe(second);
    expect(clients[0].connect).toHaveBeenCalledOnce();
    expect(clients[1].connect).toHaveBeenCalledOnce();
  });

  it("does not close the Worker client when a repository releases it", async () => {
    const client = fakeClient();
    const pool = createHyperdrivePgPool(CONNECTION_STRING, () => client);

    const acquired = await pool.connect();
    acquired.release();

    expect(client.end).not.toHaveBeenCalled();
  });

  it("exposes Kysely pool lifecycle members without closing request clients", async () => {
    const client = fakeClient();
    const pool = createHyperdrivePgPool(CONNECTION_STRING, () => client);

    expect(pool.options).toEqual({});
    await pool.connect();
    await pool.end();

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
