import type { ExamTrack } from "./types";
import { assertTrackCatalogIntegrity, type TrackPedagogicalCatalog } from "./catalog";

export type QuestionEditorialStatus = "draft" | "source-check" | "pedagogical-review" | "expert-validation" | "published" | "update-needed" | "suspended" | "archived";
export type QuestionSourceType = "official-regulatory" | "institutional" | "pedagogical" | "original-content" | "verified-complementary";
export type EditorialReviewStage = "source" | "pedagogical" | "expert";
export type EditorialReviewDecision = "approved" | "rejected";

export interface QuestionOption { id: string; text: string; }
export interface QuestionSourceReference {
  id: string; type: QuestionSourceType; title: string; issuer: string; reference: string;
  url?: string; publishedAt?: string; verifiedAt: string; licenseNote?: string;
}
export interface QuestionVersion {
  version: number; prompt: string; options: QuestionOption[]; correctOptionId: string;
  explanation: string; difficulty: 1 | 2 | 3 | 4; estimatedSeconds: number; sources: QuestionSourceReference[];
}
export interface EditorialReview {
  stage: EditorialReviewStage; decision: EditorialReviewDecision; reviewerId: string;
  reviewedAt: string; comment?: string;
}
export interface BankQuestion {
  id: string; track: ExamTrack; domainId: string; chapterId: string; learningObjectiveId: string;
  status: QuestionEditorialStatus; currentVersion: number; versions: QuestionVersion[]; reviews: EditorialReview[];
}

const STATUSES: QuestionEditorialStatus[] = ["draft", "source-check", "pedagogical-review", "expert-validation", "published", "update-needed", "suspended", "archived"];
const SOURCE_TYPES: QuestionSourceType[] = ["official-regulatory", "institutional", "pedagogical", "original-content", "verified-complementary"];
const REVIEW_STAGES: EditorialReviewStage[] = ["source", "pedagogical", "expert"];

function assertRealDate(value: string, field: string): void {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${field} must use YYYY-MM-DD`);
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new Error(`${field} must be a real calendar date`);
  }
}

/** Validates a versioned, single-answer QCM and its exact catalogue links. */
export function assertBankQuestionValid(question: BankQuestion, catalog: TrackPedagogicalCatalog): void {
  assertTrackCatalogIntegrity(catalog);
  if (!question || typeof question !== "object") throw new Error("Question must be an object");
  if (question.track !== catalog.track) throw new Error("Question belongs to a different exam track");
  if (typeof question.id !== "string" || !question.id.trim() || question.id !== question.id.trim()) {
    throw new Error("Question ID must be non-empty and trimmed");
  }
  if (!STATUSES.includes(question.status)) throw new Error("Unsupported question editorial status");
  const domain = catalog.domains.find((item) => item.id === question.domainId);
  if (!domain) throw new Error(`Unknown question domain ${question.domainId}`);
  const chapter = domain.chapters.find((item) => item.id === question.chapterId);
  if (!chapter) throw new Error(`Question chapter ${question.chapterId} does not belong to domain ${domain.id}`);
  if (!chapter.learningObjectiveIds.includes(question.learningObjectiveId)) {
    throw new Error(`Unknown learning objective ${question.learningObjectiveId} for chapter ${chapter.id}`);
  }
  if (!Number.isInteger(question.currentVersion) || question.currentVersion < 1) throw new Error("currentVersion must be positive");
  if (!Array.isArray(question.versions) || question.versions.length === 0) throw new Error("Question must contain at least one version");
  const versions = new Set<number>();
  let highestVersion = 0;
  for (const version of question.versions) {
    if (!version || !Number.isInteger(version.version) || version.version < 1) throw new Error("Question versions need positive integer version numbers");
    if (versions.has(version.version)) throw new Error("Question version numbers must be unique");
    versions.add(version.version);
    highestVersion = Math.max(highestVersion, version.version);
    if (typeof version.prompt !== "string" || !version.prompt.trim()) throw new Error(`Question version ${version.version} needs a prompt`);
    if (typeof version.explanation !== "string" || !version.explanation.trim()) throw new Error(`Question version ${version.version} needs a detailed explanation`);
    if (!Array.isArray(version.options) || version.options.length !== 4) throw new Error(`Question version ${version.version} must have exactly four answer options`);
    const optionIds = new Set<string>();
    const optionTexts = new Set<string>();
    for (const option of version.options) {
      if (!option || typeof option.id !== "string" || typeof option.text !== "string"
        || !option.id.trim() || option.id !== option.id.trim() || !option.text.trim() || option.text !== option.text.trim()) {
        throw new Error(`Question version ${version.version} has an invalid answer option`);
      }
      if (optionIds.has(option.id)) throw new Error("Answer option IDs must be unique");
      optionIds.add(option.id);
      const normalized = option.text.toLocaleLowerCase("fr-FR");
      if (optionTexts.has(normalized)) throw new Error("Answer option texts must be distinct");
      optionTexts.add(normalized);
    }
    if (!optionIds.has(version.correctOptionId)) throw new Error(`Question version ${version.version} must reference exactly one correct option`);
    if (![1, 2, 3, 4].includes(version.difficulty)) throw new Error(`Question version ${version.version} difficulty must be between 1 and 4`);
    if (!Number.isInteger(version.estimatedSeconds) || version.estimatedSeconds < 10 || version.estimatedSeconds > 3600) {
      throw new Error(`Question version ${version.version} estimatedSeconds must be between 10 and 3600`);
    }
    if (!Array.isArray(version.sources) || version.sources.length === 0) throw new Error(`Question version ${version.version} must have at least one source reference`);
    const sourceIds = new Set<string>();
    for (const source of version.sources) {
      if (!source || typeof source.id !== "string" || !source.id.trim() || source.id !== source.id.trim() || sourceIds.has(source.id)) {
        throw new Error("Question source IDs must be unique, non-empty and trimmed");
      }
      sourceIds.add(source.id);
      if (!SOURCE_TYPES.includes(source.type)) throw new Error(`Question source ${source.id} has an unsupported type`);
      if (typeof source.title !== "string" || !source.title.trim()
        || typeof source.issuer !== "string" || !source.issuer.trim()
        || typeof source.reference !== "string" || !source.reference.trim()) {
        throw new Error(`Question source ${source.id} needs a title, issuer and reference`);
      }
      assertRealDate(source.verifiedAt, `verifiedAt for source ${source.id}`);
      if (source.publishedAt !== undefined) assertRealDate(source.publishedAt, `publishedAt for source ${source.id}`);
      if (source.url !== undefined && (typeof source.url !== "string" || !source.url.startsWith("https://"))) {
        throw new Error(`Question source ${source.id} URL must use HTTPS`);
      }
    }
  }
  if (!versions.has(question.currentVersion) || question.currentVersion !== highestVersion) {
    throw new Error("currentVersion must reference the highest available question version");
  }
  if (!Array.isArray(question.reviews)) throw new Error("Question reviews must be an array");
  const reviewedStages = new Set<EditorialReviewStage>();
  for (const review of question.reviews) {
    if (!review || !REVIEW_STAGES.includes(review.stage) || (review.decision !== "approved" && review.decision !== "rejected")) {
      throw new Error("Question has an invalid editorial review");
    }
    if (reviewedStages.has(review.stage)) throw new Error("Only one current review per editorial stage is allowed");
    reviewedStages.add(review.stage);
    if (typeof review.reviewerId !== "string" || !review.reviewerId.trim() || review.reviewerId !== review.reviewerId.trim()) {
      throw new Error(`Reviewer ID for ${review.stage} review must be non-empty and trimmed`);
    }
    assertRealDate(review.reviewedAt, `reviewedAt for ${review.stage} review`);
  }
  if (question.status === "published") {
    const blockers = getQuestionPublicationBlockers(question, catalog);
    if (blockers.length > 0) throw new Error(`Question cannot be published: ${blockers.join("; ")}`);
  }
}

export function getQuestionPublicationBlockers(question: BankQuestion, catalog: TrackPedagogicalCatalog): string[] {
  const domain = catalog.domains.find((item) => item.id === question.domainId);
  const reviews = new Map((question.reviews ?? []).map((review) => [review.stage, review]));
  const required: EditorialReviewStage[] = ["source", "pedagogical"];
  if (domain?.requiresExpertValidation) required.push("expert");
  return required.flatMap((stage) => {
    const review = reviews.get(stage);
    if (!review) return [`Missing ${stage} validation`];
    if (review.decision !== "approved") return [`${stage} validation was not approved`];
    return [];
  });
}

/** Explicit editorial action; draft questions never enter candidate practice automatically. */
export function publishBankQuestion(question: BankQuestion, catalog: TrackPedagogicalCatalog): BankQuestion {
  if (question.status === "suspended" || question.status === "archived") {
    throw new Error("Suspended or archived questions cannot be republished without a new editorial cycle");
  }
  assertBankQuestionValid({ ...question, status: "draft" }, catalog);
  const blockers = getQuestionPublicationBlockers(question, catalog);
  if (blockers.length > 0) throw new Error(`Question cannot be published: ${blockers.join("; ")}`);
  const published: BankQuestion = {
    ...question,
    status: "published",
    versions: question.versions.map((version) => ({
      ...version,
      options: version.options.map((option) => ({ ...option })),
      sources: version.sources.map((source) => ({ ...source }))
    })),
    reviews: question.reviews.map((review) => ({ ...review }))
  };
  assertBankQuestionValid(published, catalog);
  return published;
}

export function isQuestionAvailableForPractice(question: BankQuestion): boolean {
  return question.status === "published";
}
