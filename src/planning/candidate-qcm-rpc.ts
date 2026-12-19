import type { ExamTrack } from "./types";
import type { QuestionVersion, QuestionEditorialStatus } from "./question-bank";
import type { LearningErrorCategory } from "./assessment";
import type { QuestionReportCategory, QuestionReportDecision } from "./question-reports";

/**
 * Minimal structural contract implemented by a server-side Supabase client.
 * Never pass a browser client or expose the service-role client to the browser.
 */
export interface SupabaseServerRpcClient {
  rpc(
    functionName: string,
    args: Record<string, unknown>
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export class CandidateQcmRpcError extends Error {
  constructor(message: string, readonly functionName: string) {
    super(message);
    this.name = "CandidateQcmRpcError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requiredString(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Supabase RPC returned an invalid ${key}`);
  }
  return value;
}

function requiredInteger(row: Record<string, unknown>, key: string): number {
  const value = row[key];
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error(`Supabase RPC returned an invalid ${key}`);
  }
  return value;
}

function requiredBoolean(row: Record<string, unknown>, key: string): boolean {
  const value = row[key];
  if (typeof value !== "boolean") throw new Error(`Supabase RPC returned an invalid ${key}`);
  return value;
}

function mapTrack(value: string): ExamTrack {
  if (value !== "external-classic" && value !== "external-spv") {
    throw new Error("Supabase RPC returned an unsupported exam track");
  }
  return value;
}

function mapQuestionStatus(value: string): QuestionEditorialStatus {
  const status = value.replaceAll("_", "-");
  const allowed: QuestionEditorialStatus[] = [
    "draft", "source-check", "pedagogical-review", "expert-validation",
    "published", "update-needed", "suspended", "archived"
  ];
  if (!allowed.includes(status as QuestionEditorialStatus)) {
    throw new Error("Supabase RPC returned an unsupported question status");
  }
  return status as QuestionEditorialStatus;
}

function mapReportCategory(value: string): QuestionReportCategory {
  const category = value.replaceAll("_", "-");
  const allowed: QuestionReportCategory[] = [
    "incorrect-answer", "ambiguous-wording", "multiple-valid-answers",
    "outdated-reference", "incorrect-explanation", "calculation-error", "other"
  ];
  if (!allowed.includes(category as QuestionReportCategory)) {
    throw new Error("Supabase RPC returned an unsupported report category");
  }
  return category as QuestionReportCategory;
}

function mapReportDecision(value: string): QuestionReportDecision {
  const decision = value.replaceAll("_", "-");
  const allowed: QuestionReportDecision[] = [
    "confirmed-no-change", "corrected", "suspended", "rejected", "duplicate"
  ];
  if (!allowed.includes(decision as QuestionReportDecision)) {
    throw new Error("Supabase RPC returned an unsupported report decision");
  }
  return decision as QuestionReportDecision;
}

function mapErrorCategory(value: unknown): LearningErrorCategory | undefined {
  if (value === null || value === undefined) return undefined;
  const allowed: LearningErrorCategory[] = [
    "knowledge-gap", "confusion", "calculation", "misreading", "reasoning", "rushed"
  ];
  if (typeof value !== "string" || !allowed.includes(value as LearningErrorCategory)) {
    throw new Error("Supabase RPC returned an unsupported learning error category");
  }
  return value as LearningErrorCategory;
}

async function callOne(
  client: SupabaseServerRpcClient,
  functionName: string,
  args: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const result = await client.rpc(functionName, args);
  if (result.error) throw new CandidateQcmRpcError(result.error.message, functionName);
  const rows = Array.isArray(result.data) ? result.data : result.data === null ? [] : [result.data];
  if (rows.length !== 1 || !isRecord(rows[0])) {
    throw new CandidateQcmRpcError("La base n'a pas renvoyé un résultat unique valide.", functionName);
  }
  return rows[0];
}

function assertTrustedUuid(value: string, field: string): void {
  if (typeof value !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error(`${field} must be a trusted UUID`);
  }
}

export interface RpcPracticeSession {
  id: string;
  track: ExamTrack;
  status: "active" | "completed" | "abandoned";
  startedAt: string;
}

export async function startCandidatePracticeSessionRpc(
  client: SupabaseServerRpcClient,
  authenticatedCandidateId: string,
  track: ExamTrack
): Promise<RpcPracticeSession> {
  assertTrustedUuid(authenticatedCandidateId, "authenticatedCandidateId");
  if (track !== "external-classic" && track !== "external-spv") {
    throw new Error("Unsupported exam track");
  }
  const row = await callOne(client, "start_candidate_practice_session", {
    p_candidate_id: authenticatedCandidateId,
    p_track_id: track
  });
  const status = requiredString(row, "session_status");
  if (!["active", "completed", "abandoned"].includes(status)) {
    throw new Error("Supabase RPC returned an unsupported practice session status");
  }
  return {
    id: requiredString(row, "session_id"),
    track: mapTrack(requiredString(row, "track_id")),
    status: status as RpcPracticeSession["status"],
    startedAt: requiredString(row, "started_at")
  };
}

export interface RpcIssuedQuestion {
  deliveryToken: string;
  question: {
    id: string;
    version: number;
    track: ExamTrack;
    domainId: string;
    chapterId: string;
    learningObjectiveId: string;
    prompt: string;
    options: { id: string; text: string }[];
    difficulty: 1 | 2 | 3 | 4;
    estimatedSeconds: number;
  };
  issuedAt: string;
}

function mapIssuedQuestion(row: Record<string, unknown>): RpcIssuedQuestion {
  const rawOptions = row.options;
  if (!Array.isArray(rawOptions) || rawOptions.length !== 4) {
    throw new Error("Supabase RPC returned an invalid candidate option list");
  }
  const options = rawOptions.map((option, index) => {
    if (!isRecord(option)) throw new Error(`Supabase RPC returned invalid option ${index + 1}`);
    return { id: requiredString(option, "id"), text: requiredString(option, "text") };
  });
  if (new Set(options.map(option => option.id)).size !== 4) {
    throw new Error("Supabase RPC returned duplicate candidate option IDs");
  }
  const difficulty = requiredInteger(row, "difficulty");
  if (difficulty < 1 || difficulty > 4) throw new Error("Supabase RPC returned invalid question difficulty");
  const question = {
    id: requiredString(row, "question_id"),
    version: requiredInteger(row, "question_version"),
    track: mapTrack(requiredString(row, "track_id")),
    domainId: requiredString(row, "domain_id"),
    chapterId: requiredString(row, "chapter_id"),
    learningObjectiveId: requiredString(row, "learning_objective_id"),
    prompt: requiredString(row, "prompt"),
    options,
    difficulty: difficulty as 1 | 2 | 3 | 4,
    estimatedSeconds: requiredInteger(row, "estimated_seconds")
  };
  if (question.version < 1 || question.estimatedSeconds < 10 || question.estimatedSeconds > 3600) {
    throw new Error("Supabase RPC returned invalid question version or estimated time");
  }
  return {
    deliveryToken: requiredString(row, "delivery_token"),
    question,
    issuedAt: requiredString(row, "issued_at")
  };
}

export async function issueCandidatePracticeQuestionRpc(
  client: SupabaseServerRpcClient,
  authenticatedCandidateId: string,
  sessionId: string,
  questionId: string
): Promise<RpcIssuedQuestion> {
  assertTrustedUuid(authenticatedCandidateId, "authenticatedCandidateId");
  assertTrustedUuid(sessionId, "sessionId");
  assertTrustedUuid(questionId, "questionId");
  const row = await callOne(client, "issue_candidate_practice_question", {
    p_candidate_id: authenticatedCandidateId,
    p_session_id: sessionId,
    p_question_id: questionId
  });
  // Deliberately project only candidate-safe fields. Never expose answer keys or explanations here.
  return mapIssuedQuestion(row);
}

export interface NextQuestionFilters {
  domainId?: string;
  chapterId?: string;
  difficulty?: 1 | 2 | 3 | 4;
}

/**
 * Selects and issues one published question in a single database transaction.
 * Returns null when no eligible question remains for this session/filter.
 */
export async function issueNextCandidatePracticeQuestionRpc(
  client: SupabaseServerRpcClient,
  authenticatedCandidateId: string,
  sessionId: string,
  filters: NextQuestionFilters = {}
): Promise<RpcIssuedQuestion | null> {
  assertTrustedUuid(authenticatedCandidateId, "authenticatedCandidateId");
  assertTrustedUuid(sessionId, "sessionId");
  for (const [field, value] of [["domainId", filters.domainId], ["chapterId", filters.chapterId]] as const) {
    if (value !== undefined && (typeof value !== "string" || !value.trim() || value.length > 128)) {
      throw new Error(`${field} must contain 1 to 128 characters`);
    }
  }
  if (filters.difficulty !== undefined
    && ![1, 2, 3, 4].includes(filters.difficulty)) {
    throw new Error("difficulty must be between 1 and 4");
  }
  const result = await client.rpc("issue_next_candidate_practice_question", {
    p_candidate_id: authenticatedCandidateId,
    p_session_id: sessionId,
    p_domain_id: filters.domainId ?? null,
    p_chapter_id: filters.chapterId ?? null,
    p_difficulty: filters.difficulty ?? null
  });
  if (result.error) {
    throw new CandidateQcmRpcError(result.error.message, "issue_next_candidate_practice_question");
  }
  const rows = Array.isArray(result.data) ? result.data : result.data === null ? [] : [result.data];
  if (rows.length === 0) return null;
  if (rows.length !== 1 || !isRecord(rows[0])) {
    throw new CandidateQcmRpcError(
      "La base n'a pas renvoyé un résultat unique valide.",
      "issue_next_candidate_practice_question"
    );
  }
  // SQL returns only the same safe projection as the explicit-issue RPC.
  return mapIssuedQuestion(rows[0]);
}

export interface RpcCandidateAnswer {
  attemptId: string;
  questionId: string;
  questionVersion: number;
  track: ExamTrack;
  chapterId: string;
  sessionId: string;
  selectedOptionId: string;
  correct: boolean;
  answeredAt: string;
  errorCategory?: LearningErrorCategory;
  correction: {
    correctOptionId: string;
    explanation: string;
  };
}

export async function submitCandidatePracticeAnswerRpc(
  client: SupabaseServerRpcClient,
  input: {
    authenticatedCandidateId: string;
    sessionId: string;
    deliveryToken: string;
    selectedOptionId: string;
    idempotencyKey: string;
    errorCategory?: LearningErrorCategory;
  }
): Promise<RpcCandidateAnswer> {
  assertTrustedUuid(input.authenticatedCandidateId, "authenticatedCandidateId");
  assertTrustedUuid(input.sessionId, "sessionId");
  assertTrustedUuid(input.deliveryToken, "deliveryToken");
  assertTrustedUuid(input.selectedOptionId, "selectedOptionId");
  assertTrustedUuid(input.idempotencyKey, "idempotencyKey");
  const row = await callOne(client, "submit_candidate_practice_answer", {
    p_candidate_id: input.authenticatedCandidateId,
    p_session_id: input.sessionId,
    p_delivery_token: input.deliveryToken,
    p_selected_option_id: input.selectedOptionId,
    p_idempotency_key: input.idempotencyKey,
    p_error_category: input.errorCategory ?? null
  });
  const category = mapErrorCategory(row.error_category);
  return {
    attemptId: requiredString(row, "attempt_id"),
    questionId: requiredString(row, "question_id"),
    questionVersion: requiredInteger(row, "question_version"),
    track: mapTrack(requiredString(row, "track_id")),
    chapterId: requiredString(row, "chapter_id"),
    sessionId: requiredString(row, "session_id"),
    selectedOptionId: requiredString(row, "selected_option_id"),
    correct: requiredBoolean(row, "is_correct"),
    answeredAt: requiredString(row, "answered_at"),
    ...(category ? { errorCategory: category } : {}),
    correction: {
      correctOptionId: requiredString(row, "correct_option_id"),
      explanation: requiredString(row, "explanation")
    }
  };
}

export interface RpcQuestionReport {
  id: string;
  questionId: string;
  questionVersion: number;
  category: QuestionReportCategory;
  description: string;
  suggestedAnswer?: string;
  status: "open" | "in-review" | "resolved";
  submittedAt: string;
}

export async function createCandidateQuestionReportRpc(
  client: SupabaseServerRpcClient,
  input: {
    authenticatedCandidateId: string;
    sessionId: string;
    deliveryToken: string;
    category: QuestionReportCategory;
    description: string;
    suggestedAnswer?: string;
  }
): Promise<RpcQuestionReport> {
  assertTrustedUuid(input.authenticatedCandidateId, "authenticatedCandidateId");
  assertTrustedUuid(input.sessionId, "sessionId");
  assertTrustedUuid(input.deliveryToken, "deliveryToken");
  const row = await callOne(client, "create_candidate_question_report", {
    p_candidate_id: input.authenticatedCandidateId,
    p_session_id: input.sessionId,
    p_delivery_token: input.deliveryToken,
    p_category: input.category,
    p_description: input.description,
    p_suggested_answer: input.suggestedAnswer ?? null
  });
  const status = requiredString(row, "report_status");
  if (!["open", "in_review", "resolved"].includes(status)) {
    throw new Error("Supabase RPC returned an unsupported report status");
  }
  const suggested = row.suggested_answer;
  if (suggested !== null && suggested !== undefined && typeof suggested !== "string") {
    throw new Error("Supabase RPC returned an invalid suggested answer");
  }
  return {
    id: requiredString(row, "report_id"),
    questionId: requiredString(row, "question_id"),
    questionVersion: requiredInteger(row, "question_version"),
    category: mapReportCategory(requiredString(row, "category")),
    description: requiredString(row, "description"),
    ...(typeof suggested === "string" ? { suggestedAnswer: suggested } : {}),
    status: status === "in_review" ? "in-review" : status as RpcQuestionReport["status"],
    submittedAt: requiredString(row, "created_at")
  };
}

export async function moveCandidateQuestionReportIntoReviewRpc(
  client: SupabaseServerRpcClient,
  authenticatedEditorId: string,
  reportId: string
): Promise<{ reportId: string; status: "in-review"; reviewedAt: string }> {
  assertTrustedUuid(authenticatedEditorId, "authenticatedEditorId");
  assertTrustedUuid(reportId, "reportId");
  const row = await callOne(client, "move_candidate_question_report_into_review", {
    p_actor_id: authenticatedEditorId,
    p_report_id: reportId
  });
  if (requiredString(row, "report_status") !== "in_review") {
    throw new Error("Supabase RPC did not move the report into review");
  }
  return {
    reportId: requiredString(row, "report_id"),
    status: "in-review",
    reviewedAt: requiredString(row, "reviewed_at")
  };
}

export interface RpcEditorialResolution {
  reportId: string;
  decision: QuestionReportDecision;
  reportStatus: "resolved";
  questionId: string;
  questionVersion: number;
  questionStatus: QuestionEditorialStatus;
  resolvedAt: string;
}

function serializeCorrectedVersion(version: QuestionVersion): Record<string, unknown> {
  return {
    prompt: version.prompt,
    explanation: version.explanation,
    difficulty: version.difficulty,
    estimatedSeconds: version.estimatedSeconds,
    correctOptionId: version.correctOptionId,
    options: version.options.map(option => ({ id: option.id, text: option.text })),
    sources: version.sources.map(source => ({
      type: source.type.replaceAll("-", "_"),
      title: source.title,
      issuer: source.issuer,
      reference: source.reference,
      url: source.url ?? null,
      publishedAt: source.publishedAt ?? null,
      verifiedAt: source.verifiedAt,
      licenseNote: source.licenseNote ?? null
    }))
  };
}

export async function resolveCandidateQuestionReportRpc(
  client: SupabaseServerRpcClient,
  authenticatedEditorId: string,
  reportId: string,
  input: {
    decision: QuestionReportDecision;
    adminComment: string;
    correctedVersion?: QuestionVersion;
  }
): Promise<RpcEditorialResolution> {
  assertTrustedUuid(authenticatedEditorId, "authenticatedEditorId");
  assertTrustedUuid(reportId, "reportId");
  if (input.decision === "corrected" && !input.correctedVersion) {
    throw new Error("A corrected question version is required");
  }
  if (input.decision !== "corrected" && input.correctedVersion) {
    throw new Error("A corrected version is only allowed for a correction");
  }
  const row = await callOne(client, "resolve_candidate_question_report", {
    p_actor_id: authenticatedEditorId,
    p_report_id: reportId,
    p_decision: input.decision,
    p_admin_comment: input.adminComment,
    p_corrected_version: input.correctedVersion ? serializeCorrectedVersion(input.correctedVersion) : null
  });
  if (requiredString(row, "report_status") !== "resolved") {
    throw new Error("Supabase RPC did not resolve the question report");
  }
  return {
    reportId: requiredString(row, "report_id"),
    decision: mapReportDecision(requiredString(row, "report_decision")),
    reportStatus: "resolved",
    questionId: requiredString(row, "question_id"),
    questionVersion: requiredInteger(row, "question_version"),
    questionStatus: mapQuestionStatus(requiredString(row, "question_status")),
    resolvedAt: requiredString(row, "resolved_at")
  };
}
