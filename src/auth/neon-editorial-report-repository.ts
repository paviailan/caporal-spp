import type { PoolClient } from "pg";
import type { EditorialReportEvent, EditorialReportRepository, EditorialReportTransaction } from "../planning/editorial-report-service";
import type { QuestionReport, QuestionReportDecision, QuestionReportStatus } from "../planning/question-reports";
import type { BankQuestion, EditorialReview, QuestionSourceReference, QuestionVersion } from "../planning/question-bank";
import { createPostgresEditorialAuthorizationRepository } from "./postgres-editorial-authorization";

type Row = Record<string, unknown>;

function dateOnly(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "string") return value.slice(0, 10);
  throw new Error("PostgreSQL returned an invalid date");
}
function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return new Date(value).toISOString();
  throw new Error("PostgreSQL returned an invalid timestamp");
}
function requiredString(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== "string" || !value) throw new Error(`PostgreSQL returned invalid ${key}`);
  return value;
}
function requiredNumber(row: Row, key: string): number {
  const value = Number(row[key]);
  if (!Number.isInteger(value)) throw new Error(`PostgreSQL returned invalid ${key}`);
  return value;
}
function statusFromDb(value: string): QuestionReportStatus {
  const normalized = value.replaceAll("_", "-");
  if (normalized !== "open" && normalized !== "in-review" && normalized !== "resolved") {
    throw new Error("PostgreSQL returned an unsupported question report status");
  }
  return normalized;
}
function decisionFromDb(value: unknown): QuestionReportDecision | undefined {
  if (value === null || value === undefined) return undefined;
  const normalized = String(value).replaceAll("_", "-");
  const allowed: QuestionReportDecision[] = ["confirmed-no-change","corrected","suspended","rejected","duplicate"];
  if (!allowed.includes(normalized as QuestionReportDecision)) throw new Error("PostgreSQL returned an unsupported report decision");
  return normalized as QuestionReportDecision;
}
function toDb(value: string): string { return value.replaceAll("-", "_"); }
function mapReport(row: Row): QuestionReport {
  const status = statusFromDb(requiredString(row, "status"));
  const decision = decisionFromDb(row.decision);
  return {
    id: requiredString(row, "id"),
    questionId: requiredString(row, "question_id"),
    questionVersion: requiredNumber(row, "question_version"),
    questionPromptSnapshot: requiredString(row, "prompt_snapshot"),
    reporterId: requiredString(row, "reporter_id"),
    category: requiredString(row, "category").replaceAll("_", "-") as QuestionReport["category"],
    description: requiredString(row, "description"),
    ...(typeof row.suggested_answer === "string" ? { suggestedAnswer: row.suggested_answer } : {}),
    status,
    submittedAt: dateOnly(row.created_at),
    ...(decision ? { decision } : {}),
    ...(typeof row.resolved_by === "string" ? { reviewedBy: row.resolved_by } : {}),
    ...(status === "resolved" && row.resolved_at ? { reviewedAt: dateOnly(row.resolved_at) } : {}),
    ...(typeof row.admin_comment === "string" ? { adminComment: row.admin_comment } : {})
  };
}
function mapSource(row: Row): QuestionSourceReference {
  return {
    id: requiredString(row, "id"),
    type: requiredString(row, "source_type").replaceAll("_", "-") as QuestionSourceReference["type"],
    title: requiredString(row, "title"),
    issuer: requiredString(row, "issuer"),
    reference: requiredString(row, "reference"),
    ...(typeof row.url === "string" ? { url: row.url } : {}),
    ...(row.published_at ? { publishedAt: dateOnly(row.published_at) } : {}),
    verifiedAt: dateOnly(row.verified_at),
    ...(typeof row.license_note === "string" ? { licenseNote: row.license_note } : {})
  };
}
function mapVersion(row: Row, options: Row[], sources: Row[]): QuestionVersion {
  return {
    version: requiredNumber(row, "version"),
    prompt: requiredString(row, "prompt"),
    options: options.map(option => ({
      id: requiredString(option, "id"),
      text: requiredString(option, "option_text")
    })),
    correctOptionId: requiredString(row, "correct_option_id"),
    explanation: requiredString(row, "explanation"),
    difficulty: requiredNumber(row, "difficulty") as 1 | 2 | 3 | 4,
    estimatedSeconds: requiredNumber(row, "estimated_seconds"),
    sources: sources.map(mapSource)
  };
}

export interface NeonEditorialPool {
  connect(): Promise<NeonEditorialClient>;
}
export interface NeonEditorialClient {
  query(text: string, values?: unknown[]): Promise<{ rows: Row[]; rowCount: number | null }>;
  release(): void;
}

/**
 * PostgreSQL implementation of the editorial transaction contract.
 * All role checks, reads, conditional writes and audit inserts use one PoolClient.
 */
export function createNeonEditorialReportRepository(pool: NeonEditorialPool): EditorialReportRepository {
  return {
    async withEditorialTransaction<T>(operation: (transaction: EditorialReportTransaction) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      let inTransaction = false;
      try {
        await client.query("begin");
        inTransaction = true;
        const transaction: EditorialReportTransaction = {
          ...createPostgresEditorialAuthorizationRepository({
            async query(sql, parameters) {
              const result = await client.query(sql, parameters);
              return { rows: result.rows as { role: string }[] };
            }
          }),
          async appendQuestionEvent(event) {
            await client.query(
              `insert into app_private.question_editorial_events
                (question_id, question_version, actor_id, event_type, event_payload, created_at)
               values ($1::uuid, $2, $3::uuid, $4, $5::jsonb, $6::timestamptz)`,
              [event.questionId, event.version, event.actorId, event.eventType, JSON.stringify(event.payload), event.createdAt]
            );
          },
          async listReports(filter) {
            const status = filter.status ? toDb(filter.status) : null;
            const [rows, count] = await Promise.all([
              client.query(
                `select id, reporter_id, question_id, question_version, prompt_snapshot,
                        category, description, suggested_answer, status, decision,
                        admin_comment, reviewed_at, resolved_by, resolved_at, created_at
                   from app_private.question_reports
                  where ($1::text is null or status = $1)
                  order by created_at desc, id desc
                  limit $2 offset $3`,
                [status, filter.limit, filter.offset]
              ),
              client.query(
                `select count(*)::int as total
                   from app_private.question_reports
                  where ($1::text is null or status = $1)`,
                [status]
              )
            ]);
            return {
              items: rows.rows.map(mapReport),
              total: requiredNumber(count.rows[0] ?? {}, "total"),
              limit: filter.limit,
              offset: filter.offset
            };
          },
          async getReport(reportId) {
            const result = await client.query(
              `select id, reporter_id, question_id, question_version, prompt_snapshot,
                      category, description, suggested_answer, status, decision,
                      admin_comment, reviewed_at, resolved_by, resolved_at, created_at
                 from app_private.question_reports
                where id = $1::uuid
                for update`,
              [reportId]
            );
            return result.rows[0] ? mapReport(result.rows[0]) : null;
          },
          async getQuestion(questionId) {
            const questionResult = await client.query(
              `select q.id, q.track_id, q.domain_id, q.chapter_id, q.learning_objective_id,
                      q.status, q.current_version
                 from app_private.questions q
                where q.id = $1::uuid
                for update`,
              [questionId]
            );
            const q = questionResult.rows[0];
            if (!q) return null;
            const versionResult = await client.query(
              `select question_id, version, prompt, explanation, difficulty,
                      estimated_seconds, correct_option_id
                 from app_private.question_versions
                where question_id = $1::uuid
                order by version`,
              [questionId]
            );
            const versions: QuestionVersion[] = [];
            for (const version of versionResult.rows) {
              const [options, sources] = await Promise.all([
                client.query(
                  `select id, option_text from app_private.question_options
                    where question_id = $1::uuid and version = $2 order by position`,
                  [questionId, version.version]
                ),
                client.query(
                  `select id, source_type, title, issuer, reference, url, published_at,
                          verified_at, license_note
                     from app_private.question_sources
                    where question_id = $1::uuid and version = $2 order by created_at, id`,
                  [questionId, version.version]
                )
              ]);
              versions.push(mapVersion(version, options.rows, sources.rows));
            }
            const reviewResult = await client.query(
              `select stage, decision, reviewer_id, reviewed_at, comment
                 from app_private.editorial_reviews
                where question_id = $1::uuid and version = $2
                order by stage`,
              [questionId, q.current_version]
            );
            const allReviewResult = await client.query(
              `select stage, decision, reviewer_id, reviewed_at, comment
                 from app_private.editorial_reviews
                where question_id = $1::uuid and version = $2
                order by stage`,
              [questionId, q.current_version]
            );
            const reviews: EditorialReview[] = allReviewResult.rows.map(row => ({
              stage: requiredString(row, "stage") as EditorialReview["stage"],
              decision: requiredString(row, "decision") as EditorialReview["decision"],
              reviewerId: requiredString(row, "reviewer_id"),
              reviewedAt: dateOnly(row.reviewed_at),
              ...(typeof row.comment === "string" ? { comment: row.comment } : {})
            }));
            return {
              id: requiredString(q, "id"),
              track: requiredString(q, "track_id") as BankQuestion["track"],
              domainId: requiredString(q, "domain_id"),
              chapterId: requiredString(q, "chapter_id"),
              learningObjectiveId: requiredString(q, "learning_objective_id"),
              status: requiredString(q, "status").replaceAll("_", "-") as BankQuestion["status"],
              currentVersion: requiredNumber(q, "current_version"),
              versions,
              reviews
            };
          },
          async updateReport(report, expectedStatus) {
            const status = toDb(report.status);
            const decision = report.decision ? toDb(report.decision) : null;
            const resolvedAt = report.reviewedAt ? new Date(`${report.reviewedAt}T00:00:00.000Z`) : null;
            const result = await client.query(
              `update app_private.question_reports
                  set status = $1,
                      decision = $2,
                      admin_comment = $3,
                      resolved_by = $4::uuid,
                      reviewed_at = case when $1 = 'in_review' then now()
                                         when $1 = 'resolved' then coalesce(reviewed_at, $5::timestamptz)
                                         else reviewed_at end,
                      resolved_at = case when $1 = 'resolved' then $5::timestamptz else null end
                where id = $6::uuid and status = $7`,
              [status, decision, report.adminComment ?? null, report.reviewedBy ?? null, resolvedAt, report.id, toDb(expectedStatus)]
            );
            if (result.rowCount !== 1) throw new Error("Question report status changed concurrently");
          },
          async recordQuestionReview(questionId, version, review) {
            await client.query(
              `insert into app_private.editorial_reviews
                (question_id, version, stage, decision, reviewer_id, comment, reviewed_at)
               values ($1::uuid, $2, $3, $4, $5::uuid, $6, $7::date)`,
              [questionId, version, review.stage, review.decision, review.reviewerId, review.comment ?? null, review.reviewedAt]
            );
          },
          async updateQuestion(question, expectedCurrentVersion) {
            if (question.currentVersion > expectedCurrentVersion) {
              const version = question.versions.find(item => item.version === question.currentVersion);
              if (!version) throw new Error("Corrected question version is missing");
              await client.query(
                `insert into app_private.question_versions
                  (question_id, version, prompt, explanation, difficulty, estimated_seconds, correct_option_id, created_by)
                 values ($1::uuid, $2, $3, $4, $5, $6, $7::uuid, null)`,
                [question.id, version.version, version.prompt, version.explanation, version.difficulty, version.estimatedSeconds, version.correctOptionId]
              );
              for (let index = 0; index < version.options.length; index++) {
                const option = version.options[index];
                await client.query(
                  `insert into app_private.question_options (id, question_id, version, option_text, position)
                   values ($1::uuid, $2::uuid, $3, $4, $5)`,
                  [option.id, question.id, version.version, option.text, index + 1]
                );
              }
              for (const source of version.sources) {
                await client.query(
                  `insert into app_private.question_sources
                    (question_id, version, source_type, title, issuer, reference, url, published_at, verified_at, license_note)
                   values ($1::uuid, $2, $3, $4, $5, $6, $7, $8::date, $9::date, $10)`,
                  [question.id, version.version, toDb(source.type), source.title, source.issuer, source.reference, source.url ?? null, source.publishedAt ?? null, source.verifiedAt, source.licenseNote ?? null]
                );
              }
            }
            const result = await client.query(
              `update app_private.questions
                  set status = $1, current_version = $2, updated_at = now()
                where id = $3::uuid and current_version = $4`,
              [toDb(question.status), question.currentVersion, question.id, expectedCurrentVersion]
            );
            if (result.rowCount !== 1) throw new Error("Question version changed concurrently");
          },
          async appendReportEvent(event: EditorialReportEvent) {
            await client.query(
              `insert into app_private.question_report_events
                (report_id, actor_id, event_type, event_payload, created_at)
               values ($1::uuid, $2::uuid, $3, $4::jsonb, $5::timestamptz)`,
              [event.reportId, event.actorId, event.eventType, JSON.stringify(event.payload), event.createdAt]
            );
          }
        };
        const value = await operation(transaction);
        await client.query("commit");
        inTransaction = false;
        return value;
      } catch (error) {
        if (inTransaction) {
          try { await client.query("rollback"); } catch { /* preserve original failure */ }
        }
        throw error;
      } finally {
        client.release();
      }
    }
  };
}
