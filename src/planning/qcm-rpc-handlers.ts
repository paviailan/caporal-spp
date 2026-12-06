import {
  parseDeliveryId,
  parsePracticeSessionId,
  parseStartPracticeSessionBody,
  parseSubmitPracticeAnswerBody,
  parseSubmitQuestionReportBody,
  QcmApiValidationError
} from "./qcm-api-contract";
import {
  CandidateQcmRpcError,
  createCandidateQuestionReportRpc,
  issueNextCandidatePracticeQuestionRpc,
  startCandidatePracticeSessionRpc,
  submitCandidatePracticeAnswerRpc,
  type NextQuestionFilters,
  type SupabaseServerRpcClient
} from "./candidate-qcm-rpc";

export interface CandidateQcmRpcAuthenticator {
  /** Must validate the real server-side Supabase Auth session. */
  getAuthenticatedUserId(): Promise<string | null>;
}

export interface CandidateQcmRpcHandlerDependencies {
  authenticator: CandidateQcmRpcAuthenticator;
  /** Must return a server-only client; never expose its service-role key to a browser. */
  getRpcClient(): SupabaseServerRpcClient;
}

export type CandidateQcmRpcHttpResponse =
  | { status: 200 | 201; body: { data: unknown } }
  | { status: 400 | 401 | 404 | 409 | 500; body: { error: { code: string; message: string } } };

class QcmRpcNotFoundError extends Error {}

function errorResponse(
  status: 400 | 401 | 404 | 409 | 500,
  code: string,
  message: string
): CandidateQcmRpcHttpResponse {
  return { status, body: { error: { code, message } } };
}

function mapRpcFailure(error: unknown): CandidateQcmRpcHttpResponse {
  if (error instanceof QcmRpcNotFoundError) {
    return errorResponse(404, "no_question_available", "Aucune question publiée ne correspond à ces critères.");
  }
  if (error instanceof QcmApiValidationError) {
    return errorResponse(400, "invalid_request", error.message);
  }
  if (error instanceof CandidateQcmRpcError) {
    const message = error.message.toLowerCase();
    if (/not found|not available|no eligible|unavailable/.test(message)) {
      return errorResponse(404, "not_found", "La ressource demandée est introuvable ou indisponible.");
    }
    if (/already|not active|does not match|consumed|conflict|stale/.test(message)) {
      return errorResponse(409, "conflict", "Cette opération n'est plus possible dans l'état actuel de la session.");
    }
    if (/required|unsupported|must be|between|invalid|does not belong/.test(message)) {
      return errorResponse(400, "invalid_request", "Les données transmises ne permettent pas cette opération.");
    }
  }
  return errorResponse(500, "internal_error", "Une erreur interne est survenue. Réessayez ultérieurement.");
}

async function executeAuthenticated(
  dependencies: CandidateQcmRpcHandlerDependencies,
  operation: (candidateId: string, client: SupabaseServerRpcClient) => Promise<{ status: 200 | 201; data: unknown }>
): Promise<CandidateQcmRpcHttpResponse> {
  try {
    const candidateId = await dependencies.authenticator.getAuthenticatedUserId();
    if (typeof candidateId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(candidateId)) {
      return errorResponse(401, "unauthenticated", "Une session utilisateur valide est nécessaire.");
    }
    // Do not even construct/use the privileged RPC client until authentication succeeds.
    const client = dependencies.getRpcClient();
    const result = await operation(candidateId, client);
    return { status: result.status, body: { data: result.data } };
  } catch (error) {
    return mapRpcFailure(error);
  }
}

function parseNextQuestionFilters(value: unknown): NextQuestionFilters {
  if (value === undefined) return {};
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new QcmApiValidationError("filters must be a JSON object");
  }
  const filters = value as Record<string, unknown>;
  const unknown = Object.keys(filters).filter(key => !["domainId", "chapterId", "difficulty"].includes(key));
  if (unknown.length) throw new QcmApiValidationError(`filters contains unsupported field: ${unknown[0]}`);
  const result: NextQuestionFilters = {};
  for (const key of ["domainId", "chapterId"] as const) {
    const field = filters[key];
    if (field !== undefined) {
      if (typeof field !== "string" || !field.trim() || field.trim().length > 128) {
        throw new QcmApiValidationError(`${key} must contain 1 to 128 characters`);
      }
      result[key] = field.trim();
    }
  }
  if (filters.difficulty !== undefined) {
    if (typeof filters.difficulty !== "number" || !Number.isInteger(filters.difficulty)
      || filters.difficulty < 1 || filters.difficulty > 4) {
      throw new QcmApiValidationError("difficulty must be an integer between 1 and 4");
    }
    result.difficulty = filters.difficulty as 1 | 2 | 3 | 4;
  }
  return result;
}

export function handleRpcStartPracticeSession(
  input: { body: unknown },
  dependencies: CandidateQcmRpcHandlerDependencies
): Promise<CandidateQcmRpcHttpResponse> {
  return executeAuthenticated(dependencies, async (candidateId, client) => {
    const body = parseStartPracticeSessionBody(input.body);
    const session = await startCandidatePracticeSessionRpc(client, candidateId, body.track);
    return { status: 201, data: session };
  });
}

export function handleRpcGetNextPracticeQuestion(
  input: { sessionId: unknown; filters?: unknown },
  dependencies: CandidateQcmRpcHandlerDependencies
): Promise<CandidateQcmRpcHttpResponse> {
  return executeAuthenticated(dependencies, async (candidateId, client) => {
    const sessionId = parsePracticeSessionId(input.sessionId);
    const filters = parseNextQuestionFilters(input.filters);
    const issued = await issueNextCandidatePracticeQuestionRpc(client, candidateId, sessionId, filters);
    if (!issued) throw new QcmRpcNotFoundError("No question is available for this session and filter.");
    return {
      status: 200,
      data: {
        deliveryId: issued.deliveryToken,
        question: issued.question,
        issuedAt: issued.issuedAt
      }
    };
  });
}

export function handleRpcSubmitPracticeAnswer(
  input: { sessionId: unknown; body: unknown },
  dependencies: CandidateQcmRpcHandlerDependencies
): Promise<CandidateQcmRpcHttpResponse> {
  return executeAuthenticated(dependencies, async (candidateId, client) => {
    const sessionId = parsePracticeSessionId(input.sessionId);
    const body = parseSubmitPracticeAnswerBody(input.body);
    const answer = await submitCandidatePracticeAnswerRpc(client, {
      authenticatedCandidateId: candidateId,
      sessionId,
      deliveryToken: body.deliveryId,
      selectedOptionId: body.selectedOptionId,
      idempotencyKey: body.idempotencyKey,
      ...(body.errorCategory ? { errorCategory: body.errorCategory } : {})
    });
    return { status: 200, data: answer };
  });
}

export function handleRpcSubmitQuestionReport(
  input: { sessionId: unknown; deliveryId: unknown; body: unknown },
  dependencies: CandidateQcmRpcHandlerDependencies
): Promise<CandidateQcmRpcHttpResponse> {
  return executeAuthenticated(dependencies, async (candidateId, client) => {
    const sessionId = parsePracticeSessionId(input.sessionId);
    const deliveryToken = parseDeliveryId(input.deliveryId);
    const body = parseSubmitQuestionReportBody(input.body);
    const report = await createCandidateQuestionReportRpc(client, {
      authenticatedCandidateId: candidateId,
      sessionId,
      deliveryToken,
      category: body.category,
      description: body.description,
      ...(body.suggestedAnswer === undefined ? {} : { suggestedAnswer: body.suggestedAnswer })
    });
    return { status: 201, data: report };
  });
}
