import type { EditorialAuthorizationRepository } from "../planning/editorial-authorization";

export interface EditorialRoleQueryResult {
  readonly rows: readonly { readonly role: string }[];
}

export interface EditorialRoleQueryable {
  query(
    sql: string,
    parameters: readonly unknown[]
  ): Promise<EditorialRoleQueryResult>;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Creates a role reader over a PostgreSQL Pool or an already checked-out
 * PoolClient. Pass the transaction's PoolClient when the role check must be
 * atomic with the protected editorial write.
 *
 * The caller must supply the UUID from a validated Better Auth server session.
 * This adapter intentionally has no grant/revoke methods.
 */
export function createPostgresEditorialAuthorizationRepository(
  database: EditorialRoleQueryable
): EditorialAuthorizationRepository {
  return {
    async getRolesForUser(authenticatedUserId: string): Promise<readonly string[]> {
      if (typeof authenticatedUserId !== "string" || !UUID_PATTERN.test(authenticatedUserId)) {
        throw new Error("A valid server-authenticated UUID is required to read editorial roles");
      }

      const result = await database.query(
        `select role
           from app_private.user_roles
          where user_id = $1::uuid
            and revoked_at is null
          order by role asc
          for share`,
        [authenticatedUserId.toLowerCase()]
      );

      return result.rows.map(row => row.role);
    }
  };
}
