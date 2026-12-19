import type { ExamTrack } from "./types";
import { getTrackPedagogicalCatalog } from "./catalog";
import {
  createCandidateQuestionDelivery,
  gradeIssuedCandidateAnswer,
  type CandidateAnswerResult,
  type CandidateQuestionView,
  type IssuedQuestionRecord
} from "./candidate-question";
import {
  submitQuestionReport,
  type QuestionReport,
  type QuestionReportCategory
} from "./question-reports";
import type { BankQuestion } from "./question-bank";
import {
  parseDeliveryId,
  parsePracticeSessionId,
  parseStartPracticeSessionBody,
  parseSubmitPracticeAnswerBody,
  parseSubmitQuestionReportBody,
  QcmApiValidationError
} from "./qcm-api-contract";

export interface CandidatePracticeSession {
  id: string;
  candidateId: string;
  track: ExamTrack;
  status: "active" | "completed" | "abandoned";
  startedAt: string;
  completedAt?: string;
}

export interface StoredIssuedQuestion {
  deliveryId: string;
  question: BankQuestion;
  issuance: IssuedQuestionRecord;
  consumedAt?: string;
}

export interface StoredPracticeAnswer {
  deliveryId: string;
  idempotencyKey: string;
  selectedOptionId: string;
  errorCategory?: CandidateAnswerResult["attempt"]["errorCategory"];
  result: CandidateAnswerResult;
}

export interface NewQuestionReportRecord {
  deliveryId: string;
  reporterId: string;
  report: QuestionReport;
}

/**
 * Every method is called inside withCandidateQcmTransaction.
 * The adapter must use SQL transactions, lock session/issuance rows where
 * indicated, and enforce unique delivery and idempotency constraints.
 */
export interface CandidateQcmTransaction {
  createPracticeSession(input: {
    candidateId: string;
    track: ExamTrack;
    startedAt: string;
  }): Promise<CandidatePracticeSession>;
  getPracticeSession(sessionId: string, candidateId: string, lockForUpdate: boolean): Promise<CandidatePracticeSession | null>;
  /** Select only a published question on this track, excluding already issued questions as required by the anti-repeat policy. */
  selectNextPublishedQuestion(session: CandidatePracticeSession): Promise<BankQuestion | null>;
  insertIssuedQuestion(input: {
    question: BankQuestion;
    issuance: IssuedQuestionRecord;
  }): Promise<{ deliveryId: string }>;
  getIssuedQuestion(deliveryId: string, sessionId: string, candidateId: string, lockForUpdate: boolean): Promise<StoredIssuedQuestion | null>;
  findPracticeAnswerByIdempotencyKey(candidateId: string, idempotencyKey: string): Promise<StoredPracticeAnswer | null>;
  findPracticeAnswerByDelivery(deliveryId: string): Promise<StoredPracticeAnswer | null>;
  /** Must atomically insert the attempt and consume the delivery exactly once. */
  recordPracticeAnswer(input: StoredPracticeAnswer, answeredAt: string): Promise<CandidateAnswerResult>;
  /** Must enforce one report per delivery and take prompt/version from the stored issuance. */
  insertQuestionReport(input: NewQuestionReportRecord): Promise<QuestionReport>;
}

export interface CandidateQcmRepository {
  withCandidateQcmTransaction<T>(
    authenticatedCandidateId: string,
    operation: (transaction: CandidateQcmTransaction) => Promise<T>
  ): Promise<T>;
}

export interface CandidateQcmAuthenticator {
  /** Validates the server-side Auth session. Never accepts an ID from request data. */
  getAuthenticatedUserId(): Promise<string | null>;
}

export interface CandidateQcmHandlerDependencies {
  authenticator: CandidateQcmAuthenticator;
  repository: CandidateQcmRepository;
  now(): string;
  createId(): string;
}

export type CandidateQcmApiResponse =
  | { status: 200 | 201; body: { data: unknown } }
  | { status: 400 | 401 | 404 | 409 | 500; body: { error: { code: string; message: string } } };

class QcmApiConflictError extends Error {}
class QcmApiNotFoundError extends Error {}

function errorResponse(
  status: 400 | 401 | 404 | 409 | 500,
  code: string,
  message: string
): CandidateQcmApiResponse {
  return { status, body: { error: { code, message } } };
}

function mapFailure(error: unknown): CandidateQcmApiResponse {
  if (error instanceof QcmApiValidationError) {
    return errorResponse(400, "invalid_request", error.message);
  }
  if (error instanceof QcmApiNotFoundError) {
    return errorResponse(404, "not_found", error.message);
  }
  if (error instanceof QcmApiConflictError) {
    return errorResponse(409, "conflict", error.message);
  }
  if (error instanceof Error) {
    if (/Selected option does not belong|A selected answer option is required|Unsupported learning error category|An error category can only be attached/i.test(error.message)) {
      return errorResponse(400, "invalid_answer", "La réponse ou la catégorie d'erreur est invalide.");
    }
    if (/already been consumed|not active|suspended or archived|does not match|no longer available|already has a report|unique constraint/i.test(error.message)) {
      return errorResponse(409, "conflict", "Cette question ou cette session ne permet plus cette opération.");
    }
  }
  return errorResponse(500, "internal_error", "Une erreur interne est survenue. Réessayez ultérieurement.");
}

async function executeAuthenticated<T>(
  dependencies: CandidateQcmHandlerDependencies,
  operation: (candidateId: string) => Promise<{ status: 200 | 201; data: T }>
): Promise<CandidateQcmApiResponse> {
  try {
    const candidateId = await dependencies.authenticator.getAuthenticatedUserId();
    if (typeof candidateId !== "string" || !candidateId.trim()
      || candidateId !== candidateId.trim() || candidateId.length > 128) {
      return errorResponse(401, "unauthenticated", "Une session utilisateur valide est nécessaire.");
    }
    const result = await operation(candidateId);
    return { status: result.status, body: { data: result.data } };
  } catch (error) {
    return mapFailure(error);
  }
}

function serverUuid(dependencies: CandidateQcmHandlerDependencies, purpose: string): string {
  const value = dependencies.createId();
  try {
    return parseDeliveryId(value);
  } catch {
    throw new Error(`Server ID generator returned an invalid UUID for ${purpose}`);
  }
}

function serverTimestamp(dependencies: CandidateQcmHandlerDependencies): string {
  const value = dependencies.now();
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== value) {
    throw new Error("Server clock must return a canonical ISO timestamp");
  }
  return value;
}

function assertSessionOwner(
  session: CandidatePracticeSession | null,
  candidateId: string,
  sessionId: string
): asserts session is CandidatePracticeSession {
  if (!session) throw new QcmApiNotFoundError("La session d'entraînement est introuvable.");
  if (session.id !== sessionId || session.candidateId !== candidateId) {
    throw new Error("Practice session repository returned a mismatched owner or ID");
  }
}

function assertActiveSession(session: CandidatePracticeSession): void {
  if (session.status !== "active") {
    throw new QcmApiConflictError("La session d'entraînement n'est plus active.");
  }
}

export function handleStartPracticeSession(
  input: { body: unknown },
  dependencies: CandidateQcmHandlerDependencies
): Promise<CandidateQcmApiResponse> {
  return executeAuthenticated(dependencies, async candidateId => {
    const body = parseStartPracticeSessionBody(input.body);
    const startedAt = serverTimestamp(dependencies);
    const session = await dependencies.repository.withCandidateQcmTransaction(candidateId, transaction =>
      transaction.createPracticeSession({ candidateId, track: body.track, startedAt })
    );
    if (session.candidateId !== candidateId || session.track !== body.track || session.status !== "active") {
      throw new Error("Practice session repository returned an invalid new session");
    }
    parsePracticeSessionId(session.id);
    return {
      status: 201,
      data: { id: session.id, track: session.track, status: session.status, startedAt: session.startedAt }
    };
  });
}

export function handleGetNextPracticeQuestion(
  input: { sessionId: unknown },
  dependencies: CandidateQcmHandlerDependencies
): Promise<CandidateQcmApiResponse> {
  return executeAuthenticated(dependencies, async candidateId => {
    const sessionId = parsePracticeSessionId(input.sessionId);
    const issuedAt = serverTimestamp(dependencies);
    const data = await dependencies.repository.withCandidateQcmTransaction(candidateId, async transaction => {
      const session = await transaction.getPracticeSession(sessionId, candidateId, true);
      assertSessionOwner(session, candidateId, sessionId);
      assertActiveSession(session);
      const question = await transaction.selectNextPublishedQuestion(session);
      if (!question) throw new QcmApiNotFoundError("Aucune question publiée n'est disponible pour ce parcours.");
      if (question.track !== session.track) throw new Error("Question selection returned a different exam track");
      const delivery = createCandidateQuestionDelivery(
        question,
        getTrackPedagogicalCatalog(session.track),
        { sessionId: session.id, issuedAt }
      );
      const stored = await transaction.insertIssuedQuestion({
        question,
        issuance: delivery.issuance
      });
      const opaqueDeliveryId = parseDeliveryId(stored.deliveryId);
      return {
        deliveryId: opaqueDeliveryId,
        question: delivery.question
      };
    });
    return { status: 200, data };
  });
}

export function handleSubmitPracticeAnswer(
  input: { sessionId: unknown; body: unknown },
  dependencies: CandidateQcmHandlerDependencies
): Promise<CandidateQcmApiResponse> {
  return executeAuthenticated(dependencies, async candidateId => {
    const sessionId = parsePracticeSessionId(input.sessionId);
    const body = parseSubmitPracticeAnswerBody(input.body);
    const answeredAt = serverTimestamp(dependencies);
    const data = await dependencies.repository.withCandidateQcmTransaction(candidateId, async transaction => {
      const session = await transaction.getPracticeSession(sessionId, candidateId, true);
      assertSessionOwner(session, candidateId, sessionId);

      const replay = await transaction.findPracticeAnswerByIdempotencyKey(candidateId, body.idempotencyKey);
      if (replay) {
        if (replay.deliveryId !== body.deliveryId
          || replay.selectedOptionId !== body.selectedOptionId
          || replay.errorCategory !== body.errorCategory
          || replay.result.attempt.sessionId !== sessionId) {
          throw new QcmApiConflictError("Cette clé d'idempotence a déjà été utilisée pour une autre réponse.");
        }
        return replay.result;
      }

      assertActiveSession(session);
      const stored = await transaction.getIssuedQuestion(body.deliveryId, sessionId, candidateId, true);
      if (!stored) throw new QcmApiNotFoundError("La question délivrée est introuvable pour cette session.");
      if (stored.deliveryId !== body.deliveryId || stored.issuance.sessionId !== session.id
        || stored.issuance.questionId !== stored.question.id
        || stored.issuance.chapterId !== stored.question.chapterId) {
        throw new Error("Issued question repository returned a mismatched delivery or session");
      }
      if (stored.question.track !== session.track || stored.issuance.track !== session.track) {
        throw new Error("Issued question does not match the candidate session track");
      }
      const existingDeliveryAnswer = await transaction.findPracticeAnswerByDelivery(body.deliveryId);
      if (stored.consumedAt || existingDeliveryAnswer) {
        throw new QcmApiConflictError("Cette question a déjà reçu une réponse.");
      }

      const result = gradeIssuedCandidateAnswer(stored.question, stored.issuance, {
        selectedOptionId: body.selectedOptionId,
        attemptId: serverUuid(dependencies, "practice attempt"),
        sessionId,
        answeredAt,
        ...(body.errorCategory ? { errorCategory: body.errorCategory } : {})
      });
      const savedResult = await transaction.recordPracticeAnswer({
        deliveryId: body.deliveryId,
        idempotencyKey: body.idempotencyKey,
        selectedOptionId: body.selectedOptionId,
        ...(body.errorCategory ? { errorCategory: body.errorCategory } : {}),
        result
      }, answeredAt);
      return savedResult;
    });
    return { status: 200, data };
  });
}

export function handleSubmitQuestionReport(
  input: { sessionId: unknown; deliveryId: unknown; body: unknown },
  dependencies: CandidateQcmHandlerDependencies
): Promise<CandidateQcmApiResponse> {
  return executeAuthenticated(dependencies, async candidateId => {
    const sessionId = parsePracticeSessionId(input.sessionId);
    const deliveryId = parseDeliveryId(input.deliveryId);
    const body = parseSubmitQuestionReportBody(input.body);
    const submittedAt = serverTimestamp(dependencies);
    const data = await dependencies.repository.withCandidateQcmTransaction(candidateId, async transaction => {
      const session = await transaction.getPracticeSession(sessionId, candidateId, true);
      assertSessionOwner(session, candidateId, sessionId);
      const stored = await transaction.getIssuedQuestion(deliveryId, sessionId, candidateId, true);
      if (!stored) throw new QcmApiNotFoundError("La question délivrée est introuvable pour cette session.");
      if (stored.deliveryId !== deliveryId || stored.issuance.track !== session.track
        || stored.question.track !== session.track || stored.issuance.questionId !== stored.question.id
        || stored.issuance.chapterId !== stored.question.chapterId || stored.issuance.sessionId !== session.id) {
        throw new Error("Issued question does not match the candidate session");
      }
      const report = submitQuestionReport(
        stored.question,
        getTrackPedagogicalCatalog(stored.question.track),
        {
          id: serverUuid(dependencies, "question report"),
          reporterId: candidateId,
          category: body.category,
          description: body.description,
          ...(body.suggestedAnswer === undefined ? {} : { suggestedAnswer: body.suggestedAnswer }),
          submittedAt: submittedAt.slice(0, 10),
          issuedVersion: stored.issuance.questionVersion
        }
      );
      const saved = await transaction.insertQuestionReport({ deliveryId, reporterId: candidateId, report });
      return {
        id: saved.id,
        questionId: saved.questionId,
        questionVersion: saved.questionVersion,
        category: saved.category,
        description: saved.description,
        suggestedAnswer: saved.suggestedAnswer,
        status: saved.status,
        submittedAt: saved.submittedAt
      };
    });
    return { status: 201, data };
  });
}
