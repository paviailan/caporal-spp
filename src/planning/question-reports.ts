import {
  assertBankQuestionValid,
  type BankQuestion,
  type QuestionVersion
} from "./question-bank";
import type { TrackPedagogicalCatalog } from "./catalog";

export type QuestionReportCategory =
  | "incorrect-answer"
  | "ambiguous-wording"
  | "multiple-valid-answers"
  | "outdated-reference"
  | "incorrect-explanation"
  | "calculation-error"
  | "other";

export type QuestionReportStatus = "open" | "in-review" | "resolved";
export type QuestionReportDecision =
  | "confirmed-no-change"
  | "corrected"
  | "suspended"
  | "rejected"
  | "duplicate";

export interface QuestionReport {
  id: string;
  questionId: string;
  questionVersion: number;
  questionPromptSnapshot: string;
  reporterId: string;
  category: QuestionReportCategory;
  description: string;
  /** Candidate's suggested answer in free text; never treated as the official answer. */
  suggestedAnswer?: string;
  status: QuestionReportStatus;
  submittedAt: string;
  decision?: QuestionReportDecision;
  reviewedBy?: string;
  reviewedAt?: string;
  adminComment?: string;
}

export interface QuestionReportActor {
  userId: string;
  role: "candidate" | "editor" | "expert_validator" | "admin";
}

export interface ResolveQuestionReportInput {
  decision: QuestionReportDecision;
  reviewedAt: string;
  adminComment: string;
  /** Required only for a correction. Must be a complete, newly reviewed question version. */
  correctedVersion?: QuestionVersion;
}

const CATEGORIES: QuestionReportCategory[] = [
  "incorrect-answer", "ambiguous-wording", "multiple-valid-answers",
  "outdated-reference", "incorrect-explanation", "calculation-error", "other"
];
const DECISIONS: QuestionReportDecision[] = [
  "confirmed-no-change", "corrected", "suspended", "rejected", "duplicate"
];

function assertDate(value: string, field: string): void {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${field} must use YYYY-MM-DD`);
  }
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new Error(`${field} must be a real calendar date`);
  }
}

function requireEditorialReviewer(actor: QuestionReportActor): void {
  if (!actor || !["editor", "admin"].includes(actor.role)
    || typeof actor.userId !== "string" || !actor.userId.trim()) {
    throw new Error("Only an authorized editor or administrator may review a question report");
  }
}

function requireResolutionPermission(actor: QuestionReportActor, decision: QuestionReportDecision): void {
  if (!actor || typeof actor.userId !== "string" || !actor.userId.trim()) {
    throw new Error("An authenticated editorial actor is required");
  }
  if (actor.role === "admin") return;
  if (actor.role === "editor" && decision !== "suspended") return;
  throw new Error("Only an administrator may suspend a question; other resolutions require an authorized editor");
}

function cloneReport(report: QuestionReport): QuestionReport {
  return { ...report };
}

export function assertQuestionReportValid(report: QuestionReport): void {
  if (!report || typeof report !== "object") throw new Error("Question report must be an object");
  for (const [field, value] of [
    ["id", report.id], ["questionId", report.questionId], ["reporterId", report.reporterId]
  ] as const) {
    if (typeof value !== "string" || !value.trim() || value !== value.trim()) {
      throw new Error(`Question report ${field} must be non-empty and trimmed`);
    }
  }
  if (!Number.isInteger(report.questionVersion) || report.questionVersion < 1) {
    throw new Error("Question report must reference a positive question version");
  }
  if (typeof report.questionPromptSnapshot !== "string" || !report.questionPromptSnapshot.trim()) {
    throw new Error("Question report must preserve the reported question wording");
  }
  if (!CATEGORIES.includes(report.category)) throw new Error("Unsupported question report category");
  if (typeof report.description !== "string" || !report.description.trim() || report.description.length > 2000) {
    throw new Error("Report description must contain 1 to 2000 characters");
  }
  if (report.suggestedAnswer !== undefined
    && (typeof report.suggestedAnswer !== "string" || !report.suggestedAnswer.trim() || report.suggestedAnswer.length > 1000)) {
    throw new Error("Suggested answer must contain 1 to 1000 characters when provided");
  }
  if (!["open", "in-review", "resolved"].includes(report.status)) throw new Error("Unsupported report status");
  assertDate(report.submittedAt, "submittedAt");
  if (report.status === "resolved") {
    if (!report.decision || !DECISIONS.includes(report.decision)) throw new Error("Resolved report needs an administrator decision");
    if (typeof report.reviewedBy !== "string" || !report.reviewedBy.trim()) throw new Error("Resolved report needs an administrator ID");
    if (!report.reviewedAt) throw new Error("Resolved report needs a review date");
    assertDate(report.reviewedAt, "reviewedAt");
    if (typeof report.adminComment !== "string" || !report.adminComment.trim()) {
      throw new Error("Resolved report needs an administrator comment");
    }
  } else if (report.decision || report.reviewedBy || report.reviewedAt || report.adminComment) {
    throw new Error("An unresolved report cannot contain an administrator decision");
  }
}

/** Candidate action: creates a report only. It never accepts a modified question or answer key. */
export function submitQuestionReport(
  question: BankQuestion,
  catalog: TrackPedagogicalCatalog,
  input: {
    id: string;
    reporterId: string;
    category: QuestionReportCategory;
    description: string;
    suggestedAnswer?: string;
    submittedAt: string;
    /** Server-stored version from the issuance record; never accepted from a browser payload. */
    issuedVersion?: number;
  }
): QuestionReport {
  assertBankQuestionValid(question, catalog);
  if (input.issuedVersion === undefined && question.status !== "published") {
    throw new Error("Only a published question can be reported from candidate practice");
  }
  if (input.issuedVersion !== undefined
    && !["published", "update-needed", "suspended"].includes(question.status)) {
    throw new Error("The issued question is no longer eligible for candidate reporting");
  }
  if (input.issuedVersion !== undefined
    && (!Number.isInteger(input.issuedVersion) || input.issuedVersion < 1)) {
    throw new Error("Issued question version must be a positive integer");
  }
  const versionNumber = input.issuedVersion ?? question.currentVersion;
  const version = question.versions.find((item) => item.version === versionNumber);
  if (!version) throw new Error("Current question version is missing");
  const report: QuestionReport = {
    id: input.id,
    questionId: question.id,
    questionVersion: version.version,
    questionPromptSnapshot: version.prompt,
    reporterId: input.reporterId,
    category: input.category,
    description: input.description,
    ...(input.suggestedAnswer === undefined ? {} : { suggestedAnswer: input.suggestedAnswer }),
    status: "open",
    submittedAt: input.submittedAt
  };
  assertQuestionReportValid(report);
  return cloneReport(report);
}

/** Editorial queue action. Candidate submissions cannot set this status. */
export function markQuestionReportInReview(
  report: QuestionReport,
  actor: QuestionReportActor
): QuestionReport {
  requireEditorialReviewer(actor);
  assertQuestionReportValid(report);
  if (report.status !== "open") throw new Error("Only an open report can be moved into review");
  return { ...cloneReport(report), status: "in-review" };
}

/**
 * Editorial resolution. Editors may resolve reports and correct questions;
 * suspension remains administrator-only. A correction creates a new version.
 */
export function resolveQuestionReport(
  report: QuestionReport,
  question: BankQuestion,
  catalog: TrackPedagogicalCatalog,
  actor: QuestionReportActor,
  input: ResolveQuestionReportInput
): { report: QuestionReport; question: BankQuestion } {
  requireResolutionPermission(actor, input.decision);
  assertQuestionReportValid(report);
  assertBankQuestionValid(question, catalog);
  if (report.status !== "open" && report.status !== "in-review") {
    throw new Error("Question report has already been resolved");
  }
  if (report.questionId !== question.id) throw new Error("Report does not belong to this question");
  if (!DECISIONS.includes(input.decision)) throw new Error("Unsupported administrator decision");
  if (typeof input.adminComment !== "string" || !input.adminComment.trim()) {
    throw new Error("Administrator resolution comment is required");
  }
  assertDate(input.reviewedAt, "reviewedAt");

  let nextQuestion: BankQuestion = question;
  if (input.decision === "corrected") {
    if (!input.correctedVersion) throw new Error("A complete corrected version is required for a correction");
    if (report.questionVersion !== question.currentVersion) {
      throw new Error("The reported version is no longer current; review the latest version before correcting");
    }
    const nextVersion = question.currentVersion + 1;
    if (input.correctedVersion.version !== nextVersion) {
      throw new Error("Corrected version must increment the current version by exactly one");
    }
    nextQuestion = {
      ...question,
      status: "update-needed",
      currentVersion: nextVersion,
      versions: [...question.versions, {
        ...input.correctedVersion,
        options: input.correctedVersion.options.map((option) => ({ ...option })),
        sources: input.correctedVersion.sources.map((source) => ({ ...source }))
      }],
      reviews: []
    };
    assertBankQuestionValid(nextQuestion, catalog);
  } else if (input.correctedVersion !== undefined) {
    throw new Error("A corrected version is allowed only with the corrected decision");
  }

  if (input.decision === "suspended") {
    nextQuestion = { ...question, status: "suspended" };
    assertBankQuestionValid(nextQuestion, catalog);
  }

  const resolved: QuestionReport = {
    ...cloneReport(report),
    status: "resolved",
    decision: input.decision,
    reviewedBy: actor.userId,
    reviewedAt: input.reviewedAt,
    adminComment: input.adminComment.trim()
  };
  assertQuestionReportValid(resolved);
  return { report: resolved, question: nextQuestion };
}
