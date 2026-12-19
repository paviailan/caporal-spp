import type { CandidateAccountRepository, CandidateAccountTransaction } from "../planning/candidate-account-service";
import type { CandidatePreparation, CandidateProfile } from "../planning/candidate-account";
import type { NeonCandidateClient, NeonCandidatePool } from "./neon-candidate-practice-repository";

type Row = Record<string, unknown>;

function requiredString(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== "string" || !value) throw new Error("PostgreSQL returned invalid " + key);
  return value;
}
function requiredNumber(row: Row, key: string): number {
  const value = Number(row[key]);
  if (!Number.isSafeInteger(value)) throw new Error("PostgreSQL returned invalid " + key);
  return value;
}
function timestamp(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value));
  if (!Number.isFinite(date.getTime())) throw new Error("PostgreSQL returned an invalid timestamp");
  return date.toISOString();
}
function dateOnly(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string") return value.slice(0, 10);
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  throw new Error("PostgreSQL returned an invalid exam date");
}
function availability(value: unknown): CandidatePreparation["weeklyAvailability"] {
  const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
  if (!Array.isArray(parsed)) throw new Error("PostgreSQL returned invalid weekly availability");
  return parsed.map(slot => {
    if (!slot || typeof slot !== "object") throw new Error("PostgreSQL returned invalid weekly availability");
    const item = slot as Record<string, unknown>;
    if (!Number.isInteger(item.weekday) || !Number.isInteger(item.minutes)) {
      throw new Error("PostgreSQL returned invalid weekly availability");
    }
    return { weekday: item.weekday as number, minutes: item.minutes as number };
  });
}
function mapProfile(row: Row): CandidateProfile {
  const id = requiredString(row, "id");
  return {
    id,
    authUserId: id,
    displayName: requiredString(row, "display_name"),
    version: requiredNumber(row, "version"),
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at)
  };
}
function mapPreparation(row: Row): CandidatePreparation {
  const status = requiredString(row, "status");
  const track = requiredString(row, "track");
  if (status !== "active" && status !== "paused" && status !== "archived") {
    throw new Error("PostgreSQL returned invalid preparation status");
  }
  if (track !== "external-classic" && track !== "external-spv") {
    throw new Error("PostgreSQL returned invalid preparation track");
  }
  return {
    id: requiredString(row, "id"),
    candidateId: requiredString(row, "candidate_id"),
    track,
    status,
    version: requiredNumber(row, "version"),
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
    ...(dateOnly(row.target_exam_date) ? { targetExamDate: dateOnly(row.target_exam_date) } : {}),
    weeklyAvailability: availability(row.weekly_availability),
    weeklyTargetMinutes: requiredNumber(row, "weekly_target_minutes"),
    physicalPreparationEnabled: row.physical_preparation_enabled === true
  };
}

async function withTransaction<T>(
  pool: NeonCandidatePool,
  candidateId: string,
  operation: (transaction: CandidateAccountTransaction) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  let active = false;
  try {
    await client.query("begin");
    active = true;
    const owner = await client.query(
      'select id from auth."user" where id = $1::uuid for update',
      [candidateId]
    );
    if (!owner.rows[0]) throw new Error("Authenticated candidate account was not found");
    const transaction = createTransaction(client, candidateId);
    const result = await operation(transaction);
    await client.query("commit");
    active = false;
    return result;
  } catch (error) {
    if (active) {
      try { await client.query("rollback"); } catch { /* preserve original failure */ }
    }
    throw error;
  } finally {
    client.release();
  }
}

function createTransaction(client: NeonCandidateClient, candidateId: string): CandidateAccountTransaction {
  return {
    async getProfile() {
      const result = await client.query(
        "select id, display_name, version, created_at, updated_at from app_private.candidate_profiles where id = $1::uuid",
        [candidateId]
      );
      return result.rows[0] ? mapProfile(result.rows[0]) : null;
    },
    async insertProfile(profile) {
      await client.query(
        "insert into app_private.candidate_profiles (id, display_name, version, created_at, updated_at) values ($1::uuid, $2, $3, $4::timestamptz, $5::timestamptz)",
        [candidateId, profile.displayName, profile.version, profile.createdAt, profile.updatedAt]
      );
    },
    async updateProfile(profile, expectedVersion) {
      const result = await client.query(
        "update app_private.candidate_profiles set display_name = $2, version = $3, updated_at = $4::timestamptz where id = $1::uuid and version = $5",
        [candidateId, profile.displayName, profile.version, profile.updatedAt, expectedVersion]
      );
      if (result.rowCount === 0) throw new Error("Stale candidate profile version conflict");
    },
    async listPreparations() {
      const result = await client.query(
        "select id, candidate_id, track, status, target_exam_date, weekly_availability, weekly_target_minutes, physical_preparation_enabled, version, created_at, updated_at from app_private.candidate_preparations where candidate_id = $1::uuid order by created_at desc",
        [candidateId]
      );
      return result.rows.map(mapPreparation);
    },
    async insertPreparation(preparation) {
      try {
        await client.query(
          "insert into app_private.candidate_preparations (id, candidate_id, track, status, target_exam_date, weekly_availability, weekly_target_minutes, physical_preparation_enabled, version, created_at, updated_at) values ($1::uuid, $2::uuid, $3, $4, $5::date, $6::jsonb, $7, $8, $9, $10::timestamptz, $11::timestamptz)",
          [preparation.id, candidateId, preparation.track, preparation.status, preparation.targetExamDate ?? null,
            JSON.stringify(preparation.weeklyAvailability), preparation.weeklyTargetMinutes,
            preparation.physicalPreparationEnabled, preparation.version, preparation.createdAt, preparation.updatedAt]
        );
      } catch (error) {
        if (isUniqueViolation(error)) throw new Error("Unique active preparation constraint");
        throw error;
      }
    },
    async updatePreparation(preparation, expectedVersion) {
      const result = await client.query(
        "update app_private.candidate_preparations set status = $3, target_exam_date = $4::date, weekly_availability = $5::jsonb, weekly_target_minutes = $6, physical_preparation_enabled = $7, version = $8, updated_at = $9::timestamptz where id = $1::uuid and candidate_id = $2::uuid and version = $10",
        [preparation.id, candidateId, preparation.status, preparation.targetExamDate ?? null,
          JSON.stringify(preparation.weeklyAvailability), preparation.weeklyTargetMinutes,
          preparation.physicalPreparationEnabled, preparation.version, preparation.updatedAt, expectedVersion]
      );
      if (result.rowCount === 0) throw new Error("Stale preparation version conflict");
    }
  };
}
function isUniqueViolation(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && (error as { code?: unknown }).code === "23505");
}

export function createNeonCandidateAccountRepository(pool: NeonCandidatePool): CandidateAccountRepository {
  return {
    withCandidateTransaction<T>(authenticatedCandidateId: string, operation: (transaction: CandidateAccountTransaction) => Promise<T>) {
      return withTransaction(pool, authenticatedCandidateId, operation);
    }
  };
}
