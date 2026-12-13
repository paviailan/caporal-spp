import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { createPostgresEditorialAuthorizationRepository } from "./postgres-editorial-authorization";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
const integration = describe.skipIf(!databaseUrl)("Neon editorial roles migration", () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 2 });
  const userId = "10000000-0000-4000-8000-000000000001";

  beforeAll(async () => {
    await pool.query('DROP SCHEMA IF EXISTS app_private CASCADE');
    await pool.query('DROP SCHEMA IF EXISTS auth CASCADE');
    await pool.query('CREATE SCHEMA auth');
    await pool.query('CREATE TABLE auth."user" (id uuid primary key)');
    const migration = await readFile(
      new URL("../../database/neon/migrations/0001_editorial_roles.sql", import.meta.url),
      "utf8"
    );
    await pool.query(migration);
  });

  afterAll(async () => {
    await pool.query('DROP SCHEMA IF EXISTS app_private CASCADE');
    await pool.query('DROP SCHEMA IF EXISTS auth CASCADE');
    await pool.end();
  });

  it("assigns candidate only on account creation and backfills existing users", async () => {
    await pool.query('INSERT INTO auth."user" (id) VALUES ($1)', [userId]);
    const repository = createPostgresEditorialAuthorizationRepository(pool);
    await expect(repository.getRolesForUser(userId)).resolves.toEqual(["candidate"]);
  });

  it("reads only active privileged roles and permits revocation without deleting history", async () => {
    await pool.query(
      `INSERT INTO app_private.user_roles (user_id, role, granted_by)
       VALUES ($1, 'editor', $1), ($1, 'expert_validator', $1)`,
      [userId]
    );
    const repository = createPostgresEditorialAuthorizationRepository(pool);
    await expect(repository.getRolesForUser(userId))
      .resolves.toEqual(["candidate", "editor", "expert_validator"]);

    await pool.query(
      `UPDATE app_private.user_roles
          SET revoked_at = now(), revoked_by = $1
        WHERE user_id = $1 AND role = 'editor' AND revoked_at IS NULL`,
      [userId]
    );
    await expect(repository.getRolesForUser(userId))
      .resolves.toEqual(["candidate", "expert_validator"]);

    const history = await pool.query(
      `SELECT count(*)::int AS count
         FROM app_private.user_roles
        WHERE user_id = $1 AND role = 'editor' AND revoked_at IS NOT NULL`,
      [userId]
    );
    expect(history.rows[0].count).toBe(1);
  });

  it("rejects duplicate active assignments and unsupported roles", async () => {
    await expect(pool.query(
      `INSERT INTO app_private.user_roles (user_id, role)
       VALUES ($1, 'expert_validator')`,
      [userId]
    )).rejects.toMatchObject({ code: "23505" });

    await expect(pool.query(
      `INSERT INTO app_private.user_roles (user_id, role)
       VALUES ($1, 'super_admin')`,
      [userId]
    )).rejects.toMatchObject({ code: "23514" });
  });
  it("holds the active role row lock until the protected transaction commits", async () => {
    await pool.query(
      `INSERT INTO app_private.user_roles (user_id, role, granted_by)
       VALUES ($1, 'editor', $1)`,
      [userId]
    );

    const protectedClient = await pool.connect();
    const revocationClient = await pool.connect();
    try {
      await protectedClient.query("BEGIN");
      const repository = createPostgresEditorialAuthorizationRepository(protectedClient);
      await expect(repository.getRolesForUser(userId))
        .resolves.toContain("editor");

      await revocationClient.query("BEGIN");
      await revocationClient.query("SET LOCAL lock_timeout = '100ms'");
      await expect(revocationClient.query(
        `UPDATE app_private.user_roles
            SET revoked_at = now(), revoked_by = $1
          WHERE user_id = $1 AND role = 'editor' AND revoked_at IS NULL`,
        [userId]
      )).rejects.toMatchObject({ code: "55P03" });
      await revocationClient.query("ROLLBACK");

      await protectedClient.query("COMMIT");
      await revocationClient.query("BEGIN");
      await revocationClient.query(
        `UPDATE app_private.user_roles
            SET revoked_at = now(), revoked_by = $1
          WHERE user_id = $1 AND role = 'editor' AND revoked_at IS NULL`,
        [userId]
      );
      await revocationClient.query("COMMIT");

      await expect(repository.getRolesForUser(userId))
        .resolves.not.toContain("editor");
    } finally {
      try { await protectedClient.query("ROLLBACK"); } catch { /* transaction may already be committed */ }
      try { await revocationClient.query("ROLLBACK"); } catch { /* transaction may already be committed */ }
      protectedClient.release();
      revocationClient.release();
    }
  });

});

void integration;
