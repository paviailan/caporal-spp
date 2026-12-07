import { createServerAuthContext, type ServerAuthProvider } from "./server-auth";
import {
  CandidateQcmRpcError,
  createCandidateQuestionReportRpc,
  issueNextCandidatePracticeQuestionRpc,
  startCandidatePracticeSessionRpc,
  submitCandidatePracticeAnswerRpc,
  type NextQuestionFilters,
  type SupabaseServerRpcClient
} from "./candidate-qcm-rpc";
import {
  parseDeliveryId,
  parsePracticeSessionId,
  parseStartPracticeSessionBody,
  parseSubmitPracticeAnswerBody,
  parseSubmitQuestionReportBody,
  QcmApiValidationError
} from "./qcm-api-contract";

export interface CandidateQcmServerAuthenticator extends ServerAuthProvider {
  /** Must read and validate the user's server-side Better Auth session. */
}

export interface CandidateQcmServiceDependencies {
  authenticator: CandidateQcmServerAuthenticator;
  /** Must be a server-only client using the service role; never pass a browser client. */
  rpcClient: SupabaseServerRpcClient;
}

export type CandidateQcmServiceResponse =
  | { status: 200 | 201; body: { data: unknown } }
  | { status: 400 | 401 | 404 | 409 | 500; body: { error: { code: string; message: string } } };

function errorResponse(
  status: 400 | 401 | 404 | 409 | 500,
  code: string,
  message: string
): CandidateQcmServiceResponse {
  return { status, body: { error: { code, message } } };
}

function isUuid(value: unknown): value is string {
  return typeof value === "string"
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function parseNextQuestionFilters(value: unknown): NextQuestionFilters {
  if (value === undefined) return {};
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new QcmApiValidationError("filters must be a JSON object");
  }
  const record = value as Record<string, unknown>;
  const unknown = Object.keys(record).find(key => !["domainId", "chapterId", "difficulty"].includes(key));
  if (unknown) throw new QcmApiValidationError(`filters contains unsupported field: ${unknown}`);

  const filters: NextQuestionFilters = {};
  for (const key of ["domainId", "chapterId"] as const) {
    const candidate = record[key];
    if (candidate !== undefined) {
      if (typeof candidate !== "string" || !candidate.trim() || candidate.trim().length > 128) {
        throw new QcmApiValidationError(`${key} must contain 1 to 128 characters`);
      }
      filters[key] = candidate.trim();
    }
  }
  if (record.difficulty !== undefined) {
    if (typeof record.difficulty !== "number" || !Number.isInteger(record.difficulty)
      || record.difficulty < 1 || record.difficulty > 4) {
      throw new QcmApiValidationError("difficulty must be an integer from 1 to 4");
    }
    filters.difficulty = record.difficulty as 1 | 2 | 3 | 4;
  }
  return filters;
}

function mapRpcFailure(error: unknown): CandidateQcmServiceResponse {
  if (error instanceof QcmApiValidationError) {
    return errorResponse(400, "invalid_request", error.message);
  }
  if (error instanceof CandidateQcmRpcError) {
    const detail = error.message.toLowerCase();
    if (/not found|was not found|introuvable|no eligible question/.test(detail)) {
      return errorResponse(404, "not_found", "La session ou la question demandée est introuvable.");
    }
    if (/not active|already consumed|already has a report|already issued|idempotency|stale|does not match/.test(detail)) {
      return errorResponse(409, "conflict", "Cette opération n'est plus possible dans l'état actuel de la session.");
    }
    if (/selected option|difficulty|error category|invalid answer/.test(detail)) {
      return errorResponse(400, "invalid_request", "Les paramètres de la réponse sont invalides.");
    }
  }
  return errorResponse(500, "internal_error", "Une erreur interne est survenue. Réessayez ultérieurement.");
}

async function executeCandidate(
  dependencies: CandidateQcmServiceDependencies,
  operation: (candidateId: string) => Promise<{ status: 200 | 201; data: unknown }>
): Promise<CandidateQcmServiceResponse> {
  try {
    const authContext = await createServerAuthContext(dependencies.authenticator);
    if (!authContext) {
      return errorResponse(401, "unauthenticated", "Une session utilisateur valide est nécessaire.");
    }
    const result = await operation(authContext.userId);
    return { status: result.status, body: { data: result.data } };
  } catch (error) {
    return mapRpcFailure(error);
  }
}

/**
 * Application-level orchestration for the candidate QCM flow.
 * The Auth identity is always read from the server session; request bodies never
 * supply candidate IDs, roles, answer keys, question versions or timestamps.
 */
export function createCandidateQcmService(dependencies: CandidateQcmServiceDependencies) {
  return {
    startSession(input: { body: unknown }): Promise<CandidateQcmServiceResponse> {
      return executeCandidate(dependencies, async candidateId => {
        const body = parseStartPracticeSessionBody(input.body);
        const session = await startCandidatePracticeSessionRpc(
          dependencies.rpcClient, candidateId, body.track
        );
        return { status: 201, data: session };
      });
    },

    nextQuestion(input: { sessionId: unknown; filters?: unknown }): Promise<CandidateQcmServiceResponse> {
      return executeCandidate(dependencies, async candidateId => {
        const sessionId = parsePracticeSessionId(input.sessionId);
        const filters = parseNextQuestionFilters(input.filters);
        const question = await issueNextCandidatePracticeQuestionRpc(
          dependencies.rpcClient, candidateId, sessionId, filters
        );
        if (!question) {
          return {
            status: 200,
            data: { question: null, message: "Aucune question supplémentaire n'est disponible pour ces critères." }
          };
        }
        return { status: 200, data: question };
      });
    },

    submitAnswer(input: { sessionId: unknown; body: unknown }): Promise<CandidateQcmServiceResponse> {
      return executeCandidate(dependencies, async candidateId => {
        const sessionId = parsePracticeSessionId(input.sessionId);
        const body = parseSubmitPracticeAnswerBody(input.body);
        const answer = await submitCandidatePracticeAnswerRpc(dependencies.rpcClient, {
          authenticatedCandidateId: candidateId,
          sessionId,
          deliveryToken: parseDeliveryId(body.deliveryId),
          selectedOptionId: body.selectedOptionId,
          idempotencyKey: body.idempotencyKey,
          ...(body.errorCategory ? { errorCategory: body.errorCategory } : {})
        });
        return { status: 200, data: answer };
      });
    },

    submitReport(input: { sessionId: unknown; deliveryId: unknown; body: unknown }): Promise<CandidateQcmServiceResponse> {
      return executeCandidate(dependencies, async candidateId => {
        const sessionId = parsePracticeSessionId(input.sessionId);
        const deliveryId = parseDeliveryId(input.deliveryId);
        const body = parseSubmitQuestionReportBody(input.body);
        const report = await createCandidateQuestionReportRpc(dependencies.rpcClient, {
          authenticatedCandidateId: candidateId,
          sessionId,
          deliveryToken: deliveryId,
          category: body.category,
          description: body.description,
          ...(body.suggestedAnswer ? { suggestedAnswer: body.suggestedAnswer } : {})
        });
        return { status: 201, data: report };
      });
    }
  };
}
