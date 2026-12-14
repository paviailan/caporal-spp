import type { Pool } from "pg";
import type { ExamTrack } from "../planning/types";

type Row = Record<string, unknown>;
export interface CandidateDiagnosticSnapshot {
  activePreparationTrack: ExamTrack | null;
  publishedQuestionCounts: Record<string, number>;
}
export interface CandidateDiagnosticRepository {
  getSnapshot(candidateId: string, track: ExamTrack): Promise<CandidateDiagnosticSnapshot>;
}
function validTrack(value: unknown): ExamTrack | null {
  return value === "external-classic" || value === "external-spv" ? value : null;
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
      const publishedQuestionCounts: Record<string, number> = {};
      for (const row of coverage.rows as Row[]) {
        if (typeof row.chapter_id !== "string" || !row.chapter_id.trim()) {
          throw new Error("Database returned an invalid diagnostic chapter ID");
        }
        const count = Number(row.published_count);
        if (!Number.isSafeInteger(count) || count < 0) {
          throw new Error("Database returned an invalid published question count");
        }
        publishedQuestionCounts[row.chapter_id] = count;
      }
      return { activePreparationTrack, publishedQuestionCounts };
    }
  };
}
