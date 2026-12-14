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
    expect(first).not.toBe(second);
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
    expect(second).not.toBe(first);

    // A stale release handle from the first lease must not unlock the second.
    first.release();
    let thirdResolved = false;
    const thirdPromise = pool.connect().then(connection => {
      thirdResolved = true;
      return connection;
    });
    await Promise.resolve();
    expect(thirdResolved).toBe(false);

    second.release();
    const third = await thirdPromise;
    third.release();
  });

  it("does not close the Worker client when a repository releases it", async () => {
    const client = fakeClient();
    const pool = createHyperdrivePgPool(CONNECTION_STRING, () => client);

    const acquired = await pool.connect();
    acquired.release();

    expect(client.end).not.toHaveBeenCalled();
  });

  it("supports Kysely pool destruction without ending the Worker-owned client", async () => {
    const client = fakeClient();
    const pool = createHyperdrivePgPool(CONNECTION_STRING, () => client);

    const acquired = await pool.connect();
    acquired.release();
    await pool.end();

    expect(pool.options).toEqual({});
    expect(client.end).not.toHaveBeenCalled();
  });

  it("closes a client whose initial connection fails and preserves the error", async () => {
    const failure = new Error("connection failed");
    const client = fakeClient(async () => { throw failure; });
    const pool = createHyperdrivePgPool(CONNECTION_STRING, () => client);

    await expect(pool.connect()).rejects.toBe(failure);
    expect(client.end).toHaveBeenCalledOnce();
  });

  it("replaces a client after its socket emits an error", async () => {
    const firstClient = fakeClient();
    const replacementClient = fakeClient();
    const factory = vi.fn<HyperdrivePgClientFactory>()
      .mockReturnValueOnce(firstClient)
      .mockReturnValueOnce(replacementClient);
    const pool = createHyperdrivePgPool(CONNECTION_STRING, factory);

    const firstLease = await pool.connect();
    firstLease.release();

    const onMock = firstClient.on as unknown as ReturnType<typeof vi.fn>;
    const errorHandler = onMock.mock.calls.find(([event]) => event === "error")?.[1] as ((error: Error) => void) | undefined;
    expect(errorHandler).toBeTypeOf("function");
    errorHandler?.(new Error("socket dropped"));

    const replacementLease = await pool.connect();
    await replacementLease.query("select 1");
    expect(replacementClient.query).toHaveBeenCalledOnce();
    expect(firstClient.end).toHaveBeenCalledOnce();
    expect(factory).toHaveBeenCalledTimes(2);
    replacementLease.release();
  });

  it("rejects an empty Hyperdrive connection string", () => {
    expect(() => createHyperdrivePgPool(" ")).toThrow("Hyperdrive connection string is required");
  });
});
