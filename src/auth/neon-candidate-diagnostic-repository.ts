import type { CandidateDiagnosticRepository, CandidateDiagnosticTransaction, CandidateDiagnosticRecord } from "../planning/candidate-diagnostic-service";
import type { CandidateDiagnosticResponse } from "../planning/candidate-diagnostic";
import type { ExamTrack } from "../planning/types";
import type { NeonCandidateClient, NeonCandidatePool } from "./neon-candidate-practice-repository";

type Row = Record<string, unknown>;

export interface CandidateDiagnosticReadinessSnapshot {
  activePreparationTrack: ExamTrack | null;
  publishedQuestionCounts: Record<string, number>;
  publishedQuestionCountsByObjective: Record<string, number>;
}
export interface CandidateDiagnosticReadinessRepository {
  getSnapshot(candidateId: string, track: ExamTrack): Promise<CandidateDiagnosticReadinessSnapshot>;
}
function requiredString(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== "string" || !value) throw new Error("PostgreSQL returned invalid " + key);
  return value;
}
function timestamp(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value));
  if (!Number.isFinite(date.getTime())) throw new Error("PostgreSQL returned an invalid diagnostic timestamp");
  return date.toISOString();
}
function mapDiagnostic(row: Row): CandidateDiagnosticRecord {
  const status = requiredString(row, "status");
  const track = requiredString(row, "track");
  if (status !== "in-progress" && status !== "completed") throw new Error("PostgreSQL returned invalid diagnostic status");
  if (track !== "external-classic" && track !== "external-spv") throw new Error("PostgreSQL returned invalid diagnostic track");
  return {
    id: requiredString(row, "id"),
    candidateId: requiredString(row, "candidate_id"),
    preparationId: requiredString(row, "preparation_id"),
    track,
    catalogVersion: requiredString(row, "catalog_version"),
    status,
    createdAt: timestamp(row.created_at),
    updatedAt: timestamp(row.updated_at),
    ...(row.completed_at ? { completedAt: timestamp(row.completed_at) } : {})
  };
}

async function withTransaction<T>(
  pool: NeonCandidatePool,
  candidateId: string,
  operation: (transaction: CandidateDiagnosticTransaction) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  let active = false;
  try {
    await client.query("begin");
    active = true;
    const owner = await client.query('select id from auth."user" where id = $1::uuid for update', [candidateId]);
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
  } finally { client.release(); }
}


async function withReadinessTransaction<T>(
  pool: NeonCandidatePool,
  candidateId: string,
  operation: (client: NeonCandidateClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  let active = false;
  try {
    await client.query("begin");
    active = true;
    const owner = await client.query('select id from auth."user" where id = $1::uuid for share', [candidateId]);
    if (!owner.rows[0]) throw new Error("Authenticated candidate account was not found");
    const result = await operation(client);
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

function validReadinessTrack(value: unknown): ExamTrack | null {
  return value === "external-classic" || value === "external-spv" ? value : null;
}

function createTransaction(client: NeonCandidateClient, candidateId: string): CandidateDiagnosticTransaction {
  return {
    async getActivePreparation() {
      const result = await client.query(
        "select id, track from app_private.candidate_preparations where candidate_id = $1::uuid and status = 'active' order by created_at desc limit 1 for update",
        [candidateId]
      );
      if (!result.rows[0]) return null;
      const row = result.rows[0];
      const track = requiredString(row, "track");
      if (track !== "external-classic" && track !== "external-spv") throw new Error("PostgreSQL returned invalid preparation track");
      return { id: requiredString(row, "id"), track };
    },
    async getActiveDiagnostic(preparationId) {
      const result = await client.query(
        "select id, candidate_id, preparation_id, track, catalog_version, status, created_at, updated_at, completed_at from app_private.candidate_diagnostics where candidate_id = $1::uuid and preparation_id = $2::uuid and status = 'in-progress' order by created_at desc limit 1 for update",
        [candidateId, preparationId]
      );
      return result.rows[0] ? mapDiagnostic(result.rows[0]) : null;
    },
    async getLatestCompletedDiagnostic(preparationId) {
      const result = await client.query(
        "select id, candidate_id, preparation_id, track, catalog_version, status, created_at, updated_at, completed_at from app_private.candidate_diagnostics where candidate_id = $1::uuid and preparation_id = $2::uuid and status = 'completed' order by completed_at desc limit 1",
        [candidateId, preparationId]
      );
      return result.rows[0] ? mapDiagnostic(result.rows[0]) : null;
    },
    async listResponses(diagnosticId) {
      const result = await client.query(
        "select chapter_id, self_assessment_level from app_private.candidate_diagnostic_responses where candidate_id = $1::uuid and diagnostic_id = $2::uuid order by chapter_id",
        [candidateId, diagnosticId]
      );
      return result.rows.map(row => {
        const level = requiredString(row, "self_assessment_level");
        if (!["not-started", "beginner", "developing", "comfortable"].includes(level)) {
          throw new Error("PostgreSQL returned invalid self-assessment level");
        }
        return { chapterId: requiredString(row, "chapter_id"), level: level as CandidateDiagnosticResponse["level"] };
      });
    },
    async createDiagnostic(diagnostic) {
      try {
        await client.query(
          "insert into app_private.candidate_diagnostics (id, candidate_id, preparation_id, track, catalog_version, status, created_at, updated_at) values ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7::timestamptz, $8::timestamptz)",
          [diagnostic.id, candidateId, diagnostic.preparationId, diagnostic.track, diagnostic.catalogVersion, diagnostic.status, diagnostic.createdAt, diagnostic.updatedAt]
        );
      } catch (error) {
        if (error && typeof error === "object" && (error as { code?: unknown }).code === "23505") {
          throw new Error("Stale diagnostic creation conflict");
        }
        throw error;
      }
    },
    async upsertResponses(diagnosticId, responses, updatedAt) {
      for (const response of responses) {
        await client.query(
          "insert into app_private.candidate_diagnostic_responses (diagnostic_id, candidate_id, chapter_id, self_assessment_level, updated_at) values ($1::uuid, $2::uuid, $3, $4, $5::timestamptz) on conflict (diagnostic_id, chapter_id) do update set self_assessment_level = excluded.self_assessment_level, updated_at = excluded.updated_at",
          [diagnosticId, candidateId, response.chapterId, response.level, updatedAt]
        );
      }
      await client.query(
        "update app_private.candidate_diagnostics set updated_at = $3::timestamptz where id = $1::uuid and candidate_id = $2::uuid and status = 'in-progress'",
        [diagnosticId, candidateId, updatedAt]
      );
    },
    async completeDiagnostic(diagnosticId, updatedAt) {
      const result = await client.query(
        "update app_private.candidate_diagnostics set status = 'completed', completed_at = $3::timestamptz, updated_at = $3::timestamptz where id = $1::uuid and candidate_id = $2::uuid and status = 'in-progress' returning id, candidate_id, preparation_id, track, catalog_version, status, created_at, updated_at, completed_at",
        [diagnosticId, candidateId, updatedAt]
      );
      if (!result.rows[0]) throw new Error("Stale diagnostic completion conflict");
      return mapDiagnostic(result.rows[0]);
    }
  };
}

export function createNeonCandidateDiagnosticRepository(
  pool: NeonCandidatePool
): CandidateDiagnosticRepository & CandidateDiagnosticReadinessRepository {
  return {
    withCandidateTransaction<T>(candidateId: string, operation: (transaction: CandidateDiagnosticTransaction) => Promise<T>) {
      return withTransaction(pool, candidateId, operation);
    },
    async getSnapshot(candidateId, track) {
      return withReadinessTransaction(pool, candidateId, async client => {
        const preparation = await client.query(
          "select track from app_private.candidate_preparations where candidate_id = $1::uuid and status = 'active' order by created_at desc limit 1 for share",
          [candidateId]
        );
        const activePreparationTrack = preparation.rows[0]
          ? validReadinessTrack(preparation.rows[0].track)
          : null;
        const coverage = await client.query(
          `select q.chapter_id, count(distinct q.id)::int as published_count
             from app_private.questions q
             join app_private.question_versions qv
               on qv.question_id = q.id and qv.version = q.current_version
            where q.track_id = $1 and q.status = 'published'
            group by q.chapter_id`,
          [track]
        );
        const publishedQuestionCounts: Record<string, number> = {};
        for (const row of coverage.rows) {
          const chapterId = requiredString(row, "chapter_id");
          const count = Number(row.published_count);
          if (!Number.isSafeInteger(count) || count < 0) {
            throw new Error("PostgreSQL returned invalid published question count");
          }
          publishedQuestionCounts[chapterId] = count;
        }
        const objectiveCoverage = await client.query(
          `select q.learning_objective_id, count(distinct q.id)::int as published_count
             from app_private.questions q
             join app_private.question_versions qv
               on qv.question_id = q.id and qv.version = q.current_version
            where q.track_id = $1 and q.status = 'published'
            group by q.learning_objective_id`,
          [track]
        );
        const publishedQuestionCountsByObjective: Record<string, number> = {};
        for (const row of objectiveCoverage.rows) {
          const objectiveId = requiredString(row, "learning_objective_id");
          const count = Number(row.published_count);
          if (!Number.isSafeInteger(count) || count < 0) {
            throw new Error("PostgreSQL returned invalid published question count");
          }
          publishedQuestionCountsByObjective[objectiveId] = count;
        }
        return { activePreparationTrack, publishedQuestionCounts, publishedQuestionCountsByObjective };
      });
    }
  };
}
