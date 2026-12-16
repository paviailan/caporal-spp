import { createServerAuthContext, type ServerAuthProvider } from "./server-auth";
import {
  parseDeliveryId,
  parsePracticeSessionId,
  parseStartPracticeSessionBody,
  parseSubmitPracticeAnswerBody,
  parseSubmitQuestionReportBody,
  QcmApiValidationError
} from "./qcm-api-contract";
import {
  CandidatePracticeConflictError,
  CandidatePracticeNotFoundError,
  CandidatePracticeValidationError,
  type CandidatePracticeRepository,
  type CandidateQuestionFilters
} from "../auth/neon-candidate-practice-repository";

export type NeonCandidateQcmResponse =
  | { status: 200 | 201; body: { data: unknown } }
  | { status: 400 | 401 | 404 | 409 | 500; body: { error: { code: string; message: string } } };

function failure(
  status: 400 | 401 | 404 | 409 | 500,
  code: string,
  message: string
): NeonCandidateQcmResponse {
  return { status, body: { error: { code, message } } };
}

function parseTrack(value: unknown): "external-classic" | "external-spv" {
  if (value !== "external-classic" && value !== "external-spv") {
    throw new QcmApiValidationError("track must be external-classic or external-spv");
  }
  return value;
}

function parseFilters(value: unknown): CandidateQuestionFilters {
  if (value === undefined) return {};
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new QcmApiValidationError("filters must be a JSON object");
  }
  const record = value as Record<string, unknown>;
  const unknown = Object.keys(record).find(key => !["domainId", "chapterId", "difficulty"].includes(key));
  if (unknown) throw new QcmApiValidationError(`filters contains unsupported field: ${unknown}`);
  const filters: CandidateQuestionFilters = {};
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

function mapFailure(error: unknown): NeonCandidateQcmResponse {
  if (error instanceof QcmApiValidationError || error instanceof CandidatePracticeValidationError) {
    return failure(400, "invalid_request", error.message);
  }
  if (error instanceof CandidatePracticeNotFoundError) {
    return failure(404, "not_found", "La session ou la question demandée est introuvable.");
  }
  if (error instanceof CandidatePracticeConflictError) {
    return failure(409, "conflict", "Cette opération n'est plus possible dans l'état actuel de la session.");
  }
  return failure(500, "internal_error", "Une erreur interne est survenue. Réessayez ultérieurement.");
}

/**
 * Neon-backed candidate QCM service. Candidate identity is obtained only from
 * the trusted server session; request bodies cannot provide user IDs or roles.
 */
export function createNeonCandidateQcmService(dependencies: {
  authenticator: ServerAuthProvider;
  repository: CandidatePracticeRepository;
}) {
  const repository = dependencies.repository;

  async function execute(
    operation: (candidateId: string) => Promise<{ status: 200 | 201; data: unknown }>
  ): Promise<NeonCandidateQcmResponse> {
    try {
      const auth = await createServerAuthContext(dependencies.authenticator);
      if (!auth) return failure(401, "unauthenticated", "Une session utilisateur valide est nécessaire.");
      const result = await operation(auth.userId);
      return { status: result.status, body: { data: result.data } };
    } catch (error) {
      return mapFailure(error);
    }
  }

  return {
    startSession(input: { body: unknown }): Promise<NeonCandidateQcmResponse> {
      return execute(async candidateId => {
        const body = parseStartPracticeSessionBody(input.body);
        const session = await repository.startSession(candidateId, body.track);
        return { status: 201, data: session };
      });
    },

    nextQuestion(input: { sessionId: unknown; filters?: unknown }): Promise<NeonCandidateQcmResponse> {
      return execute(async candidateId => {
        const sessionId = parsePracticeSessionId(input.sessionId);
        const filters = parseFilters(input.filters);
        const issued = await repository.issueNextQuestion(candidateId, sessionId, filters);
        if (!issued) {
          return {
            status: 200,
            data: { question: null, message: "Aucune question supplémentaire n'est disponible pour ces critères." }
          };
        }
        return {
          status: 200,
          data: {
            deliveryId: issued.deliveryToken,
            question: issued.question,
            issuedAt: issued.issuedAt
          }
        };
      });
    },

    submitAnswer(input: { sessionId: unknown; body: unknown }): Promise<NeonCandidateQcmResponse> {
      return execute(async candidateId => {
        const sessionId = parsePracticeSessionId(input.sessionId);
        const body = parseSubmitPracticeAnswerBody(input.body);
        const answer = await repository.submitAnswer({
          candidateId,
          sessionId,
          deliveryToken: parseDeliveryId(body.deliveryId),
          selectedOptionId: body.selectedOptionId,
          idempotencyKey: body.idempotencyKey,
          ...(body.errorCategory ? { errorCategory: body.errorCategory } : {})
        });
        return { status: 200, data: answer };
      });
    },

    submitReport(input: { sessionId: unknown; deliveryId: unknown; body: unknown }): Promise<NeonCandidateQcmResponse> {
      return execute(async candidateId => {
        const sessionId = parsePracticeSessionId(input.sessionId);
        const deliveryToken = parseDeliveryId(input.deliveryId);
        const body = parseSubmitQuestionReportBody(input.body);
        const report = await repository.submitReport({
          candidateId,
          sessionId,
          deliveryToken,
          category: body.category,
          description: body.description,
          ...(body.suggestedAnswer ? { suggestedAnswer: body.suggestedAnswer } : {})
        });
        return { status: 201, data: report };
      });
    },

    listOwnReports(): Promise<NeonCandidateQcmResponse> {
      return execute(async candidateId => ({ status: 200, data: await repository.listOwnReports(candidateId) }));
    },

    listSessions(input: { track?: unknown } = {}): Promise<NeonCandidateQcmResponse> {
      return execute(async candidateId => {
        const examTrack = input.track === undefined ? undefined : parseTrack(input.track);
        const sessions = await repository.listSessions(candidateId, examTrack);
        return { status: 200, data: sessions };
      });
    },

    getProgress(input: { track: unknown }): Promise<NeonCandidateQcmResponse> {
      return execute(async candidateId => {
        const examTrack = parseTrack(input.track);
        const today = new Date().toISOString().slice(0, 10);
        const progress = await repository.getProgress(candidateId, examTrack, today);
        return { status: 200, data: progress };
      });
    },

    completeSession(input: { sessionId: unknown }): Promise<NeonCandidateQcmResponse> {
      return execute(async candidateId => {
        const sessionId = parsePracticeSessionId(input.sessionId);
        const session = await repository.closeSession(candidateId, sessionId, "completed");
        return { status: 200, data: session };
      });
    },

    abandonSession(input: { sessionId: unknown }): Promise<NeonCandidateQcmResponse> {
      return execute(async candidateId => {
        const sessionId = parsePracticeSessionId(input.sessionId);
        const session = await repository.closeSession(candidateId, sessionId, "abandoned");
        return { status: 200, data: session };
      });
    }
  };
}
