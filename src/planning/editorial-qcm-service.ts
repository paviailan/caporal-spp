import { createServerAuthContext } from "./server-auth";
import { authorizeEditorialAction } from "./editorial-authorization";
import {
  CandidateQcmRpcError,
  moveCandidateQuestionReportIntoReviewRpc,
  resolveCandidateQuestionReportRpc,
  type SupabaseServerRpcClient
} from "./candidate-qcm-rpc";
import { getQuestionPublicationBlockers, type QuestionVersion, type QuestionSourceType } from "./question-bank";
import { getTrackPedagogicalCatalog } from "./catalog";
import type { QuestionReportDecision } from "./question-reports";
import type { CandidateQcmServerAuthenticator } from "./candidate-qcm-service";
import {
  listQuestionReports,
  moveQuestionReportIntoReview,
  publishEditorialQuestion,
  reviewEditorialQuestion,
  resolveEditorialQuestionReport,
  type EditorialReportRepository
} from "./editorial-report-service";

export interface EditorialQcmServiceDependencies {
  authenticator: CandidateQcmServerAuthenticator;
  /** Server-only service-role RPC client. Never expose it to browser code. */
  rpcClient: SupabaseServerRpcClient;
}

export type EditorialQcmServiceResponse =
  | { status: 200; body: { data: unknown } }
  | { status: 400 | 401 | 403 | 404 | 409 | 500; body: { error: { code: string; message: string } } };

const DECISIONS: readonly QuestionReportDecision[] = [
  "confirmed-no-change", "corrected", "suspended", "rejected", "duplicate"
];
const SOURCE_TYPES: readonly QuestionSourceType[] = [
  "official-regulatory", "institutional", "pedagogical", "original-content", "verified-complementary"
];

class EditorialQcmValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EditorialQcmValidationError";
  }
}

function fail(message: string): never {
  throw new EditorialQcmValidationError(message);
}

function object(value: unknown, field: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return fail(`${field} must be an object`);
  }
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, allowed: readonly string[], field: string): void {
  const unknown = Object.keys(value).find(key => !allowed.includes(key));
  if (unknown) fail(`${field} contains unsupported field: ${unknown}`);
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    return fail(`${field} must contain 1 to ${max} characters`);
  }
  return value.trim();
}

function uuid(value: unknown, field: string): string {
  if (typeof value !== "string"
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    return fail(`${field} must be a valid UUID`);
  }
  return value.toLowerCase();
}

function realDate(value: unknown, field: string): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return fail(`${field} must use YYYY-MM-DD`);
  }
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    return fail(`${field} must be a real calendar date`);
  }
  return value;
}

function parseCorrectedVersion(value: unknown): QuestionVersion {
  const version = object(value, "correctedVersion");
  exactKeys(version, [
    "version", "prompt", "options", "correctOptionId", "explanation",
    "difficulty", "estimatedSeconds", "sources"
  ], "correctedVersion");

  if (!Number.isInteger(version.version) || (version.version as number) < 1) {
    fail("correctedVersion.version must be a positive integer");
  }
  if (!Number.isInteger(version.difficulty) || ![1, 2, 3, 4].includes(version.difficulty as number)) {
    fail("correctedVersion.difficulty must be between 1 and 4");
  }
  if (!Number.isInteger(version.estimatedSeconds)
    || (version.estimatedSeconds as number) < 10 || (version.estimatedSeconds as number) > 3600) {
    fail("correctedVersion.estimatedSeconds must be between 10 and 3600");
  }

  if (!Array.isArray(version.options) || version.options.length !== 4) {
    fail("correctedVersion.options must contain exactly four choices");
  }
  const options = version.options.map((raw, index) => {
    const option = object(raw, `options[${index}]`);
    exactKeys(option, ["id", "text"], `options[${index}]`);
    return { id: uuid(option.id, `options[${index}].id`), text: text(option.text, `options[${index}].text`, 1000) };
  });
  if (new Set(options.map(option => option.id)).size !== 4
    || new Set(options.map(option => option.text.toLocaleLowerCase("fr-FR"))).size !== 4) {
    fail("correctedVersion options must have unique IDs and distinct texts");
  }

  const correctOptionId = uuid(version.correctOptionId, "correctedVersion.correctOptionId");
  if (!options.some(option => option.id === correctOptionId)) {
    fail("correctedVersion.correctOptionId must reference one of the four options");
  }

  if (!Array.isArray(version.sources) || version.sources.length < 1 || version.sources.length > 20) {
    fail("correctedVersion.sources must contain between 1 and 20 sources");
  }
  const sources = version.sources.map((raw, index) => {
    const source = object(raw, `sources[${index}]`);
    exactKeys(source, [
      "id", "type", "title", "issuer", "reference", "url",
      "publishedAt", "verifiedAt", "licenseNote"
    ], `sources[${index}]`);
    if (!SOURCE_TYPES.includes(source.type as QuestionSourceType)) {
      fail(`sources[${index}].type is unsupported`);
    }
    const url = source.url === undefined ? undefined : text(source.url, `sources[${index}].url`, 2000);
    if (url !== undefined && (!url.startsWith("https://") || !URL.canParse(url))) {
      fail(`sources[${index}].url must be a valid HTTPS URL`);
    }
    const publishedAt = source.publishedAt === undefined
      ? undefined : realDate(source.publishedAt, `sources[${index}].publishedAt`);
    return {
      id: text(source.id, `sources[${index}].id`, 128),
      type: source.type as QuestionSourceType,
      title: text(source.title, `sources[${index}].title`, 500),
      issuer: text(source.issuer, `sources[${index}].issuer`, 500),
      reference: text(source.reference, `sources[${index}].reference`, 500),
      ...(url ? { url } : {}),
      ...(publishedAt ? { publishedAt } : {}),
      verifiedAt: realDate(source.verifiedAt, `sources[${index}].verifiedAt`),
      ...(source.licenseNote === undefined ? {} : { licenseNote: text(source.licenseNote, `sources[${index}].licenseNote`, 2000) })
    };
  });

  return {
    version: version.version as number,
    prompt: text(version.prompt, "correctedVersion.prompt", 10000),
    options,
    correctOptionId,
    explanation: text(version.explanation, "correctedVersion.explanation", 10000),
    difficulty: version.difficulty as 1 | 2 | 3 | 4,
    estimatedSeconds: version.estimatedSeconds as number,
    sources
  };
}

function errorResponse(
  status: 400 | 401 | 403 | 404 | 409 | 500,
  code: string,
  message: string
): EditorialQcmServiceResponse {
  return { status, body: { error: { code, message } } };
}

function mapFailure(error: unknown): EditorialQcmServiceResponse {
  if (error instanceof EditorialQcmValidationError) {
    return errorResponse(400, "invalid_request", error.message);
  }
  if (error instanceof CandidateQcmRpcError) {
    const detail = error.message.toLowerCase();
    if (/role is required|only an administrator|forbidden|insufficient/.test(detail)) {
      return errorResponse(403, "forbidden", "Vous ne disposez pas des droits nécessaires pour cette action.");
    }
    if (/not found|was not found/.test(detail)) {
      return errorResponse(404, "not_found", "Le signalement ou la question est introuvable.");
    }
    if (/already been resolved|no longer current|already resolved|cannot be corrected/.test(detail)) {
      return errorResponse(409, "conflict", "Le signalement ou la version de la question a changé. Actualisez la file avant de réessayer.");
    }
    if (/must contain|unsupported|must be|corrected version/.test(detail)) {
      return errorResponse(400, "invalid_request", "Les informations de résolution sont invalides.");
    }
  }
  if (error instanceof Error) {
    const detail = error.message.toLowerCase();
    if (/forbidden|insufficient|access denied|only an administrator|only an editor|authorized editorial role/.test(detail)) {
      return errorResponse(403, "forbidden", "Vous ne disposez pas des droits nécessaires pour cette action.");
    }
    if (/not found|was not found/.test(detail)) {
      return errorResponse(404, "not_found", "Le signalement ou la question est introuvable.");
    }
    if (/already been resolved|already resolved|already been reviewed|no longer current|changed concurrently|only an open report|already published/.test(detail)) {
      return errorResponse(409, "conflict", "Le signalement ou la version de la question a changé. Actualisez la file avant de réessayer.");
    }
    if (/must |unsupported|contains unsupported|invalid|requires|is required|not required|awaiting|cannot |needs |missing /.test(detail)) {
      return errorResponse(400, "invalid_request", error.message);
    }
  }
  return errorResponse(500, "internal_error", "Une erreur interne est survenue. Réessayez ultérieurement.");
}

async function executeEditorial(
  dependencies: EditorialQcmServiceDependencies,
  operation: (actorId: string) => Promise<unknown>
): Promise<EditorialQcmServiceResponse> {
  try {
    const authContext = await createServerAuthContext(dependencies.authenticator);
    if (!authContext) {
      return errorResponse(401, "unauthenticated", "Une session utilisateur valide est nécessaire.");
    }
    const data = await operation(authContext.userId);
    return { status: 200, body: { data } };
  } catch (error) {
    return mapFailure(error);
  }
}

export function createEditorialQcmService(dependencies: EditorialQcmServiceDependencies) {
  return {
    moveReportIntoReview(input: { reportId: unknown }): Promise<EditorialQcmServiceResponse> {
      return executeEditorial(dependencies, async actorId => {
        const reportId = uuid(input.reportId, "reportId");
        return moveCandidateQuestionReportIntoReviewRpc(dependencies.rpcClient, actorId, reportId);
      });
    },

    resolveReport(input: { reportId: unknown; body: unknown }): Promise<EditorialQcmServiceResponse> {
      return executeEditorial(dependencies, async actorId => {
        const reportId = uuid(input.reportId, "reportId");
        const body = object(input.body, "body");
        exactKeys(body, ["decision", "adminComment", "correctedVersion"], "body");
        if (!DECISIONS.includes(body.decision as QuestionReportDecision)) {
          fail("decision is unsupported");
        }
        const adminComment = text(body.adminComment, "adminComment", 2000);
        const correctedVersion = body.correctedVersion === undefined
          ? undefined : parseCorrectedVersion(body.correctedVersion);
        if (body.decision === "corrected" && !correctedVersion) {
          fail("correctedVersion is required for a correction");
        }
        if (body.decision !== "corrected" && correctedVersion) {
          fail("correctedVersion is only allowed for a correction");
        }
        return resolveCandidateQuestionReportRpc(dependencies.rpcClient, actorId, reportId, {
          decision: body.decision as QuestionReportDecision,
          adminComment,
          ...(correctedVersion ? { correctedVersion } : {})
        });
      });
    }
  };
}


export interface NeonEditorialQcmServiceDependencies {
  authenticator: CandidateQcmServerAuthenticator;
  repository: EditorialReportRepository;
  /** Injectable clock for deterministic tests; production defaults to server time. */
  clock?: () => Date;
}

async function executeNeonEditorial(
  dependencies: NeonEditorialQcmServiceDependencies,
  operation: (actorId: string, now: Date) => Promise<unknown>
): Promise<EditorialQcmServiceResponse> {
  try {
    const authContext = await createServerAuthContext(dependencies.authenticator);
    if (!authContext) {
      return errorResponse(401, "unauthenticated", "Une session utilisateur valide est nécessaire.");
    }
    const now = dependencies.clock?.() ?? new Date();
    const data = await operation(authContext.userId, now);
    return { status: 200, body: { data } };
  } catch (error) {
    return mapFailure(error);
  }
}

/**
 * Neon-backed editorial service. The Better Auth identity is resolved on the
 * server; role lookup, report/question reads, writes and audit events then run
 * in the repository's single PostgreSQL transaction.
 */
export function createNeonEditorialQcmService(dependencies: NeonEditorialQcmServiceDependencies) {
  return {
    getQuestion(input: { questionId: unknown }): Promise<EditorialQcmServiceResponse> {
      return executeNeonEditorial(dependencies, async actorId => {
        const questionId = uuid(input.questionId, "questionId");
        return dependencies.repository.withEditorialTransaction(async transaction => {
          await authorizeEditorialAction({ repository: transaction, authenticatedUserId: actorId, action: "questions.read" });
          const question = await transaction.getQuestion(questionId);
          if (!question) throw new Error("Question was not found");
          const catalog = getTrackPedagogicalCatalog(question.track);
          const domain = catalog.domains.find(item => item.id === question.domainId);
          return {
            question,
            requiresExpertValidation: domain?.requiresExpertValidation ?? false,
            publicationBlockers: getQuestionPublicationBlockers(question, catalog)
          };
        });
      });
    },

    listReports(input: { status?: unknown; limit?: unknown; offset?: unknown }): Promise<EditorialQcmServiceResponse> {
      return executeNeonEditorial(dependencies, async actorId => {
        const statuses = ["open", "in-review", "resolved"] as const;
        const status = input.status === undefined || input.status === "" ? undefined : input.status;
        if (status !== undefined && !statuses.includes(status as typeof statuses[number])) {
          fail("status is unsupported");
        }
        const limit = input.limit === undefined ? 20 : Number(input.limit);
        const offset = input.offset === undefined ? 0 : Number(input.offset);
        if (!Number.isInteger(limit) || limit < 1 || limit > 50) fail("limit must be between 1 and 50");
        if (!Number.isInteger(offset) || offset < 0 || offset > 10000) fail("offset must be between 0 and 10000");
        return listQuestionReports({
          repository: dependencies.repository,
          authenticatedUserId: actorId,
          filter: { ...(status ? { status: status as "open" | "in-review" | "resolved" } : {}), limit, offset }
        });
      });
    },

    reviewQuestion(input: { questionId: unknown; body: unknown }): Promise<EditorialQcmServiceResponse> {
      return executeNeonEditorial(dependencies, async (actorId, now) => {
        const questionId = uuid(input.questionId, "questionId");
        const body = object(input.body, "body");
        exactKeys(body, ["stage", "decision", "comment"], "body");
        const stages = ["source", "pedagogical", "expert"] as const;
        const decisions = ["approved", "rejected"] as const;
        if (!stages.includes(body.stage as typeof stages[number])) fail("stage is unsupported");
        if (!decisions.includes(body.decision as typeof decisions[number])) fail("decision is unsupported");
        const comment = body.comment === undefined ? undefined : text(body.comment, "comment", 2000);
        return reviewEditorialQuestion({
          repository: dependencies.repository,
          authenticatedUserId: actorId,
          questionId,
          stage: body.stage as typeof stages[number],
          decision: body.decision as typeof decisions[number],
          ...(comment ? { comment } : {}),
          reviewedAt: now.toISOString()
        });
      });
    },

    publishQuestion(input: { questionId: unknown }): Promise<EditorialQcmServiceResponse> {
      return executeNeonEditorial(dependencies, async (actorId, now) => {
        const questionId = uuid(input.questionId, "questionId");
        return publishEditorialQuestion({
          repository: dependencies.repository,
          authenticatedUserId: actorId,
          questionId,
          publishedAt: now.toISOString()
        });
      });
    },

    moveReportIntoReview(input: { reportId: unknown }): Promise<EditorialQcmServiceResponse> {
      return executeNeonEditorial(dependencies, async (actorId, now) => {
        const reportId = uuid(input.reportId, "reportId");
        return moveQuestionReportIntoReview({
          repository: dependencies.repository,
          authenticatedUserId: actorId,
          reportId,
          eventAt: now.toISOString()
        });
      });
    },

    resolveReport(input: { reportId: unknown; body: unknown }): Promise<EditorialQcmServiceResponse> {
      return executeNeonEditorial(dependencies, async (actorId, now) => {
        const reportId = uuid(input.reportId, "reportId");
        const body = object(input.body, "body");
        exactKeys(body, ["decision", "adminComment", "correctedVersion"], "body");
        if (!DECISIONS.includes(body.decision as QuestionReportDecision)) {
          fail("decision is unsupported");
        }
        const adminComment = text(body.adminComment, "adminComment", 2000);
        const correctedVersion = body.correctedVersion === undefined
          ? undefined : parseCorrectedVersion(body.correctedVersion);
        if (body.decision === "corrected" && !correctedVersion) {
          fail("correctedVersion is required for a correction");
        }
        if (body.decision !== "corrected" && correctedVersion) {
          fail("correctedVersion is only allowed for a correction");
        }
        return resolveEditorialQuestionReport({
          repository: dependencies.repository,
          authenticatedUserId: actorId,
          reportId,
          eventAt: now.toISOString(),
          resolution: {
            decision: body.decision as QuestionReportDecision,
            adminComment,
            reviewedAt: now.toISOString().slice(0, 10),
            ...(correctedVersion ? { correctedVersion } : {})
          }
        });
      });
    }
  };
}
