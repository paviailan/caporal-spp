import { getTrackPedagogicalCatalog } from "./catalog";
import {
  markQuestionReportInReview,
  resolveQuestionReport,
  type QuestionReport,
  type QuestionReportDecision,
  type ResolveQuestionReportInput
} from "./question-reports";
import {
  getQuestionPublicationBlockers,
  publishBankQuestion,
  type BankQuestion,
  type EditorialReview,
  type EditorialReviewStage,
  type EditorialReviewDecision
} from "./question-bank";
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

export interface EditorialReportQueueFilter {
  status?: QuestionReport["status"];
  limit: number;
  offset: number;
}

export interface EditorialReportQueuePage {
  items: QuestionReport[];
  total: number;
  limit: number;
  offset: number;
}

export interface QuestionEditorialEvent {
  questionId: string;
  version: number;
  actorId: string;
  eventType: "review_recorded" | "published";
  createdAt: string;
  payload: { stage?: EditorialReviewStage; decision?: EditorialReviewDecision };
}

export interface EditorialReportTransaction extends EditorialAuthorizationRepository {
  appendQuestionEvent(event: QuestionEditorialEvent): Promise<void>;
  recordQuestionReview(questionId: string, version: number, review: EditorialReview): Promise<void>;
  listReports(filter: EditorialReportQueueFilter): Promise<EditorialReportQueuePage>;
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


/** Read-only editorial queue. Authorization and data retrieval share one transaction. */
export async function listQuestionReports(input: {
  repository: EditorialReportRepository;
  authenticatedUserId: string;
  filter: EditorialReportQueueFilter;
}): Promise<EditorialReportQueuePage> {
  assertActorId(input.authenticatedUserId);
  if (!Number.isInteger(input.filter.limit) || input.filter.limit < 1 || input.filter.limit > 50) {
    throw new Error("Queue limit must be between 1 and 50");
  }
  if (!Number.isInteger(input.filter.offset) || input.filter.offset < 0 || input.filter.offset > 10000) {
    throw new Error("Queue offset must be between 0 and 10000");
  }
  if (input.filter.status !== undefined && !["open", "in-review", "resolved"].includes(input.filter.status)) {
    throw new Error("Queue status is unsupported");
  }

  return input.repository.withEditorialTransaction(async transaction => {
    await authorizeEditorialAction({
      repository: transaction,
      authenticatedUserId: input.authenticatedUserId,
      action: "question-reports.read"
    });
    return transaction.listReports(input.filter);
  });
}


function reviewAction(stage: EditorialReviewStage): EditorialAction {
  if (stage === "source") return "questions.approve-source";
  if (stage === "pedagogical") return "questions.approve-pedagogical";
  return "questions.approve-expert";
}

/** Records one review for the current version and advances its editorial gate. */
export async function reviewEditorialQuestion(input: {
  repository: EditorialReportRepository;
  authenticatedUserId: string;
  questionId: string;
  stage: EditorialReviewStage;
  decision: EditorialReviewDecision;
  comment?: string;
  reviewedAt: string;
}): Promise<BankQuestion> {
  assertActorId(input.authenticatedUserId);
  assertReportId(input.questionId);
  assertEventTimestamp(input.reviewedAt);
  return input.repository.withEditorialTransaction(async transaction => {
    const authorization = await authorizeEditorialAction({
      repository: transaction,
      authenticatedUserId: input.authenticatedUserId,
      action: reviewAction(input.stage)
    });
    const question = await transaction.getQuestion(input.questionId);
    if (!question) throw new Error("Question was not found");
    const catalog = getTrackPedagogicalCatalog(question.track);
    const domain = catalog.domains.find(item => item.id === question.domainId);
    if (!domain) throw new Error("Question domain was not found");
    if (input.stage === "expert" && !domain.requiresExpertValidation) {
      throw new Error("Expert validation is not required for this question domain");
    }
    const current = new Map(question.reviews.map(review => [review.stage, review]));
    if (current.has(input.stage)) throw new Error("This editorial stage has already been reviewed for the current version");
    if (input.stage === "source" && !["draft", "source-check"].includes(question.status)) {
      throw new Error("Question is not awaiting source validation");
    }
    if (input.stage === "pedagogical" && current.get("source")?.decision !== "approved") {
      throw new Error("Source validation must be approved before pedagogical review");
    }
    if (input.stage === "expert") {
      if (current.get("source")?.decision !== "approved" || current.get("pedagogical")?.decision !== "approved") {
        throw new Error("Source and pedagogical validations must be approved before expert validation");
      }
    }
    const review: EditorialReview = {
      stage: input.stage,
      decision: input.decision,
      reviewerId: authorization.userId,
      reviewedAt: input.reviewedAt.slice(0, 10),
      ...(input.comment ? { comment: input.comment } : {})
    };
    const nextStatus = input.decision === "rejected"
      ? "update-needed"
      : input.stage === "source"
        ? "pedagogical-review"
        : input.stage === "expert"
          ? "expert-validation"
          : question.status;
    const updated: BankQuestion = {
      ...question,
      status: nextStatus,
      reviews: [...question.reviews, review]
    };
    await transaction.recordQuestionReview(question.id, question.currentVersion, review);
    await transaction.updateQuestion(updated, question.currentVersion);
    await transaction.appendQuestionEvent({
      questionId: question.id,
      version: question.currentVersion,
      actorId: authorization.userId,
      eventType: "review_recorded",
      createdAt: input.reviewedAt,
      payload: { stage: input.stage, decision: input.decision }
    });
    return updated;
  });
}

/** Publishing is an explicit admin-only action and rechecks every gate transactionally. */
export async function publishEditorialQuestion(input: {
  repository: EditorialReportRepository;
  authenticatedUserId: string;
  questionId: string;
  publishedAt: string;
}): Promise<BankQuestion> {
  assertActorId(input.authenticatedUserId);
  assertReportId(input.questionId);
  assertEventTimestamp(input.publishedAt);
  return input.repository.withEditorialTransaction(async transaction => {
    const authorization = await authorizeEditorialAction({
      repository: transaction,
      authenticatedUserId: input.authenticatedUserId,
      action: "questions.publish"
    });
    const question = await transaction.getQuestion(input.questionId);
    if (!question) throw new Error("Question was not found");
    const catalog = getTrackPedagogicalCatalog(question.track);
    if (question.status === "published") throw new Error("Question is already published");
    const blockers = getQuestionPublicationBlockers(question, catalog);
    if (blockers.length) throw new Error(`Question cannot be published: ${blockers.join("; ")}`);
    const published = publishBankQuestion(question, catalog);
    await transaction.updateQuestion(published, question.currentVersion);
    await transaction.appendQuestionEvent({
      questionId: question.id,
      version: question.currentVersion,
      actorId: authorization.userId,
      eventType: "published",
      createdAt: input.publishedAt,
      payload: {}
    });
    return published;
  });
}
