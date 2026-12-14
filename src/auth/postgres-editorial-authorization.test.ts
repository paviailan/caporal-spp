import { describe, expect, it, vi } from "vitest";
import {
  createPostgresEditorialAuthorizationRepository,
  type EditorialRoleQueryable
} from "./postgres-editorial-authorization";

const userId = "10000000-0000-4000-8000-000000000001";

function database(rows: readonly { role: string }[] = []) {
  const query = vi.fn(async (_sql: string, _parameters: unknown[]) => ({ rows }));
  const client: EditorialRoleQueryable = { query };
  return { client, query };
}

describe("PostgreSQL editorial role repository", () => {
  it("loads only active roles for the trusted user UUID", async () => {
    const db = database([{ role: "admin" }, { role: "editor" }]);
    const repository = createPostgresEditorialAuthorizationRepository(db.client);

    await expect(repository.getRolesForUser(userId)).resolves.toEqual(["admin", "editor"]);
    expect(db.query).toHaveBeenCalledOnce();
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining("from app_private.user_roles"),
      [userId]
    );
    expect(db.query.mock.calls[0][0]).toContain("revoked_at is null");
  });


  it("re-reads roles for each authorization attempt and uses a transaction-scoped shared lock", async () => {
    const responses = [
      { rows: [{ role: "editor" }] },
      { rows: [{ role: "candidate" }] }
    ];
    const query = vi.fn(async (_sql: string, _parameters: unknown[]) => responses.shift()!);
    const repository = createPostgresEditorialAuthorizationRepository({ query });

    await expect(repository.getRolesForUser(userId)).resolves.toEqual(["editor"]);
    await expect(repository.getRolesForUser(userId)).resolves.toEqual(["candidate"]);

    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0][0]).toContain("for share");
    expect(query.mock.calls[1][0]).toContain("revoked_at is null");
  });

  it("returns no roles for a candidate with no privileged assignment", async () => {
    const repository = createPostgresEditorialAuthorizationRepository(database().client);
    await expect(repository.getRolesForUser(userId)).resolves.toEqual([]);
  });

  it("normalizes the UUID before querying", async () => {
    const db = database([{ role: "editor" }]);
    const repository = createPostgresEditorialAuthorizationRepository(db.client);
    await repository.getRolesForUser(userId.toUpperCase());
    expect(db.query).toHaveBeenCalledWith(expect.any(String), [userId]);
  });

  it.each(["", "not-a-uuid", " 10000000-0000-4000-8000-000000000001"])(
    "rejects an invalid or untrusted user identifier: %s",
    async invalidId => {
      const db = database();
      const repository = createPostgresEditorialAuthorizationRepository(db.client);
      await expect(repository.getRolesForUser(invalidId)).rejects.toThrow(/authenticated UUID/);
      expect(db.query).not.toHaveBeenCalled();
    }
  );

  it("propagates database failures instead of granting access", async () => {
    const client: EditorialRoleQueryable = {
      async query() { throw new Error("database unavailable"); }
    };
    const repository = createPostgresEditorialAuthorizationRepository(client);
    await expect(repository.getRolesForUser(userId)).rejects.toThrow("database unavailable");
  });
});
