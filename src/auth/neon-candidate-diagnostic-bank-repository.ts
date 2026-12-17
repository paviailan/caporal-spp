import type { Pool } from "pg";
import type { ExamTrack } from "../planning/types";
import type { DiagnosticQuestionCandidate } from "../planning/diagnostic-session";

type Row = Record<string, unknown>;
export interface CandidateDiagnosticBankRepository {
  listPublishedQuestions(track: ExamTrack): Promise<DiagnosticQuestionCandidate[]>;
}
export function createNeonCandidateDiagnosticBankRepository(pool: Pick<Pool, "query">): CandidateDiagnosticBankRepository {
  return {
    async listPublishedQuestions(track) {
      const result = await pool.query(
        `select q.id::text as question_id, q.current_version, q.track_id, q.chapter_id,
                q.learning_objective_id, qv.difficulty, qv.prompt, qv.explanation,
                qv.correct_option_id::text as correct_option_id,
                qo.id::text as option_id, qo.option_text
           from app_private.questions q
           join app_private.question_versions qv
             on qv.question_id = q.id and qv.version = q.current_version
           join app_private.question_options qo
             on qo.question_id = q.id and qo.version = q.current_version
          where q.track_id = $1 and q.status = 'published'
          order by q.id, qo.position`,
        [track]
      );
      const grouped = new Map<string, DiagnosticQuestionCandidate>();
      for (const raw of result.rows as Row[]) {
        const id = String(raw.question_id);
        let question = grouped.get(id);
        if (!question) {
          question = {
            id,
            version: Number(raw.current_version),
            track: raw.track_id as ExamTrack,
            chapterId: String(raw.chapter_id),
            objectiveId: String(raw.learning_objective_id),
            difficulty: Number(raw.difficulty) as 1 | 2 | 3 | 4,
            prompt: String(raw.prompt),
            explanation: String(raw.explanation),
            correctOptionId: String(raw.correct_option_id),
            options: []
          };
          grouped.set(id, question);
        }
        question.options.push({ id: String(raw.option_id), text: String(raw.option_text) });
      }
      return [...grouped.values()];
    }
  };
}
