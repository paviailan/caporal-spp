import type { ExamTrack } from "./types";
import type { LearningErrorCategory } from "./assessment";
import type { QuestionReportCategory } from "./question-reports";

export class QcmApiValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QcmApiValidationError";
  }
}

function fail(message: string): never {
  throw new QcmApiValidationError(message);
}

function asObject(value: unknown, field: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return fail(`${field} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, allowed: readonly string[], field: string): void {
  const unknown = Object.keys(value).filter(key => !allowed.includes(key));
  if (unknown.length) fail(`${field} contains unsupported field: ${unknown[0]}`);
}

function uuid(value: unknown, field: string): string {
  if (typeof value !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    return fail(`${field} must be a valid UUID`);
  }
  return value.toLowerCase();
}

const TRACKS: readonly ExamTrack[] = ["external-classic", "external-spv"];
const ERROR_CATEGORIES: readonly LearningErrorCategory[] = [
  "knowledge-gap", "confusion", "calculation", "misreading", "reasoning", "rushed"
];
const REPORT_CATEGORIES: readonly QuestionReportCategory[] = [
  "incorrect-answer", "ambiguous-wording", "multiple-valid-answers",
  "outdated-reference", "incorrect-explanation", "calculation-error", "other"
];

function boundedText(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== "string") return fail(`${field} must be text`);
  const normalized = value.trim();
  if (normalized.length < min || normalized.length > max) {
    return fail(`${field} must contain ${min} to ${max} characters`);
  }
  return normalized;
}

export function parseStartPracticeSessionBody(value: unknown): { track: ExamTrack } {
  const body = asObject(value, "body");
  exactKeys(body, ["track"], "body");
  if (!TRACKS.includes(body.track as ExamTrack)) return fail("track must be external-classic or external-spv");
  return { track: body.track as ExamTrack };
}

export function parsePracticeSessionId(value: unknown): string {
  return uuid(value, "sessionId");
}

export function parseDeliveryId(value: unknown): string {
  return uuid(value, "deliveryId");
}

export interface SubmitPracticeAnswerBody {
  deliveryId: string;
  selectedOptionId: string;
  idempotencyKey: string;
  errorCategory?: LearningErrorCategory;
}

export function parseSubmitPracticeAnswerBody(value: unknown): SubmitPracticeAnswerBody {
  const body = asObject(value, "body");
  exactKeys(body, ["deliveryId", "selectedOptionId", "idempotencyKey", "errorCategory"], "body");
  let errorCategory: LearningErrorCategory | undefined;
  if (body.errorCategory !== undefined) {
    if (!ERROR_CATEGORIES.includes(body.errorCategory as LearningErrorCategory)) {
      return fail("errorCategory is unsupported");
    }
    errorCategory = body.errorCategory as LearningErrorCategory;
  }
  return {
    deliveryId: uuid(body.deliveryId, "deliveryId"),
    selectedOptionId: uuid(body.selectedOptionId, "selectedOptionId"),
    idempotencyKey: uuid(body.idempotencyKey, "idempotencyKey"),
    ...(errorCategory ? { errorCategory } : {})
  };
}

export interface SubmitQuestionReportBody {
  category: QuestionReportCategory;
  description: string;
  suggestedAnswer?: string;
}

export function parseSubmitQuestionReportBody(value: unknown): SubmitQuestionReportBody {
  const body = asObject(value, "body");
  exactKeys(body, ["category", "description", "suggestedAnswer"], "body");
  if (!REPORT_CATEGORIES.includes(body.category as QuestionReportCategory)) {
    return fail("category is unsupported");
  }
  const description = boundedText(body.description, "description", 1, 2000);
  let suggestedAnswer: string | undefined;
  if (body.suggestedAnswer !== undefined) {
    suggestedAnswer = boundedText(body.suggestedAnswer, "suggestedAnswer", 1, 1000);
  }
  return {
    category: body.category as QuestionReportCategory,
    description,
    ...(suggestedAnswer === undefined ? {} : { suggestedAnswer })
  };
}
