import type { Pool } from "pg";
import type { ExamTrack } from "../planning/types";

type Row = Record<string, unknown>;
export interface CandidateDiagnosticSnapshot {
  activePreparationTrack: ExamTrack | null;
  publishedQuestionCounts: Record<string, number>;
  publishedQuestionCountsByObjective: Record<string, number>;
}
export interface CandidateDiagnosticRepository {
  getSnapshot(candidateId: string, track: ExamTrack): Promise<CandidateDiagnosticSnapshot>;
}
function validTrack(value: unknown): ExamTrack | null {
  return value === "external-classic" || value === "external-spv" ? value : null;
}
function readCounts(rows: Row[], key: "chapter_id" | "learning_objective_id"): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) {
    if (typeof row[key] !== "string" || !row[key].trim()) {
      throw new Error("Database returned an invalid diagnostic coverage ID");
    }
    const count = Number(row.published_count);
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new Error("Database returned an invalid published question count");
    }
    counts[row[key] as string] = count;
  }
  return counts;
}
export function createNeonCandidateDiagnosticRepository(pool: Pick<Pool, "query">): CandidateDiagnosticRepository {
  return {
    async getSnapshot(candidateId, track) {
      const preparation = await pool.query(
        "select track from app_private.candidate_preparations where candidate_id = $1::uuid and status = 'active' limit 1",
        [candidateId]
      );
      const activePreparationTrack = preparation.rows[0] ? validTrack((preparation.rows[0] as Row).track) : null;
      const coverage = await pool.query(
        `select q.chapter_id, count(distinct q.id)::int as published_count
           from app_private.questions q
           join app_private.question_versions qv
             on qv.question_id = q.id and qv.version = q.current_version
          where q.track_id = $1 and q.status = 'published'
          group by q.chapter_id`,
        [track]
      );
      const objectiveCoverage = await pool.query(
        `select q.learning_objective_id, count(distinct q.id)::int as published_count
           from app_private.questions q
           join app_private.question_versions qv
             on qv.question_id = q.id and qv.version = q.current_version
          where q.track_id = $1 and q.status = 'published'
          group by q.learning_objective_id`,
        [track]
      );
      return {
        activePreparationTrack,
        publishedQuestionCounts: readCounts(coverage.rows as Row[], "chapter_id"),
        publishedQuestionCountsByObjective: readCounts(objectiveCoverage.rows as Row[], "learning_objective_id")
      };
    }
  };
}
