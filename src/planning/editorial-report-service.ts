import { getTrackPedagogicalCatalog } from "./catalog";
import {
  markQuestionReportInReview,
  resolveQuestionReport,
  type QuestionReport,
  type QuestionReportDecision,
  type ResolveQuestionReportInput
} from "./question-reports";
import type { BankQuestion } from "./question-bank";
import {
  authorizeEditorialAction,
  type EditorialAction,
  type EditorialAuthorizationRepository
} from "./editorial-authorization";

export interface EditorialReportEvent {
  reportId: string;
  actorId: string;
  eventType: "review_started" | "resolved";
  createdAt: string;
  payload: { decision?: QuestionReportDecision };
}

export interface EditorialReportTransaction extends EditorialAuthorizationRepository {
  getReport(reportId: string): Promise<QuestionReport | null>;
  getQuestion(questionId: string): Promise<BankQuestion | null>;
  updateReport(report: QuestionReport, expectedStatus: QuestionReport["status"]): Promise<void>;
  updateQuestion(question: BankQuestion, expectedCurrentVersion: number): Promise<void>;
  appendReportEvent(event: EditorialReportEvent): Promise<void>;
}

export interface EditorialReportRepository {
  /**
   * Must execute all reads, role checks, writes and audit events atomically.
   * Conditional updates must enforce expectedStatus/currentVersion in SQL.
   */
  withEditorialTransaction<T>(
    operation: (transaction: EditorialReportTransaction) => Promise<T>
  ): Promise<T>;
}

function assertActorId(value: unknown): asserts value is string {
  if (typeof value !== "string" || !value.trim() || value !== value.trim() || value.length > 128) {
    throw new Error("A server-authenticated editorial user ID is required");
  }
}

function assertReportId(value: unknown): asserts value is string {
  if (typeof value !== "string" || !value.trim() || value !== value.trim() || value.length > 128) {
    throw new Error("A valid question report ID is required");
  }
}

function assertEventTimestamp(value: string): void {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== value) {
    throw new Error("eventAt must be a canonical ISO timestamp");
  }
}

function actionForDecision(decision: QuestionReportDecision): EditorialAction {
  switch (decision) {
    case "confirmed-no-change": return "question-reports.resolve-confirmed-no-change";
    case "corrected": return "question-reports.resolve-corrected";
    case "suspended": return "question-reports.resolve-suspended";
    case "rejected": return "question-reports.resolve-rejected";
    case "duplicate": return "question-reports.resolve-duplicate";
  }
}

function actorRole(roles: readonly string[]): "editor" | "admin" {
  if (roles.includes("admin")) return "admin";
  if (roles.includes("editor")) return "editor";
  throw new Error("Authorized editorial role was not found");
}

export async function moveQuestionReportIntoReview(input: {
  repository: EditorialReportRepository;
  authenticatedUserId: string;
  reportId: string;
  eventAt: string;
}): Promise<QuestionReport> {
  assertActorId(input.authenticatedUserId);
  assertReportId(input.reportId);
  assertEventTimestamp(input.eventAt);

  return input.repository.withEditorialTransaction(async transaction => {
    const authorization = await authorizeEditorialAction({
      repository: transaction,
      authenticatedUserId: input.authenticatedUserId,
      action: "question-reports.mark-in-review"
    });
    const report = await transaction.getReport(input.reportId);
    if (!report) throw new Error("Question report was not found");
    const reviewed = markQuestionReportInReview(report, {
      userId: authorization.userId,
      role: actorRole(authorization.roles)
    });
    await transaction.updateReport(reviewed, report.status);
    await transaction.appendReportEvent({
      reportId: report.id,
      actorId: authorization.userId,
      eventType: "review_started",
      createdAt: input.eventAt,
      payload: {}
    });
    return reviewed;
  });
}

export async function resolveEditorialQuestionReport(input: {
  repository: EditorialReportRepository;
  authenticatedUserId: string;
  reportId: string;
  resolution: ResolveQuestionReportInput;
  eventAt: string;
}): Promise<{ report: QuestionReport; question: BankQuestion }> {
  assertActorId(input.authenticatedUserId);
  assertReportId(input.reportId);
  assertEventTimestamp(input.eventAt);

  return input.repository.withEditorialTransaction(async transaction => {
    const action = actionForDecision(input.resolution.decision);
    const authorization = await authorizeEditorialAction({
      repository: transaction,
      authenticatedUserId: input.authenticatedUserId,
      action
    });
    const report = await transaction.getReport(input.reportId);
    if (!report) throw new Error("Question report was not found");
    const question = await transaction.getQuestion(report.questionId);
    if (!question) throw new Error("Reported question was not found");

    const result = resolveQuestionReport(
      report,
      question,
      getTrackPedagogicalCatalog(question.track),
      {
        userId: authorization.userId,
        role: actorRole(authorization.roles)
      },
      input.resolution
    );

    await transaction.updateReport(result.report, report.status);
    if (result.question !== question) {
      await transaction.updateQuestion(result.question, question.currentVersion);
    }
    await transaction.appendReportEvent({
      reportId: report.id,
      actorId: authorization.userId,
      eventType: "resolved",
      createdAt: input.eventAt,
      payload: { decision: input.resolution.decision }
    });
    return result;
  });
}
