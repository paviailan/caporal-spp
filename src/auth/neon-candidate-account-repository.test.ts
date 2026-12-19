import { describe, expect, it, vi } from "vitest";
import { createNeonCandidateAccountRepository } from "./neon-candidate-account-repository";
import type { NeonCandidateClient, NeonCandidatePool } from "./neon-candidate-practice-repository";

const candidateId = "10000000-0000-4000-8000-000000000001";

function fixture(ownerExists = true) {
  const calls: { sql: string; params?: unknown[] }[] = [];
  const client = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      if (sql === 'select id from auth."user" where id = $1::uuid for update') {
        return { rows: ownerExists ? [{ id: candidateId }] : [], rowCount: ownerExists ? 1 : 0 };
      }
      return { rows: [], rowCount: 0 };
    }),
    release: vi.fn()
  } as unknown as NeonCandidateClient;
  const pool = { connect: vi.fn(async () => client) } as unknown as NeonCandidatePool;
  return { repository: createNeonCandidateAccountRepository(pool), calls, client, pool };
}

describe("Neon candidate account repository", () => {
  it("locks the authenticated Better Auth user and scopes preparation reads to that ID", async () => {
    const db = fixture();
    const rows = await db.repository.withCandidateTransaction(candidateId, transaction => transaction.listPreparations());

    expect(rows).toEqual([]);
    expect(db.pool.connect).toHaveBeenCalledOnce();
    expect(db.calls[0].sql).toBe("begin");
    expect(db.calls[1].sql).toContain('from auth."user" where id = $1::uuid for update');
    expect(db.calls[1].params).toEqual([candidateId]);
    expect(db.calls[2].sql).toContain("where candidate_id = $1::uuid");
    expect(db.calls[2].params).toEqual([candidateId]);
    expect(db.calls.at(-1)?.sql).toBe("commit");
    expect(db.client.release).toHaveBeenCalledOnce();
  });

  it("rolls back and releases the client when the authenticated owner is missing", async () => {
    const db = fixture(false);

    await expect(db.repository.withCandidateTransaction(candidateId, transaction => transaction.getProfile()))
      .rejects.toThrow("Authenticated candidate account was not found");

    expect(db.calls.map(call => call.sql)).toEqual([
      "begin",
      'select id from auth."user" where id = $1::uuid for update',
      "rollback"
    ]);
    expect(db.client.release).toHaveBeenCalledOnce();
  });
});
