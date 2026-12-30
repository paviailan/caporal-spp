import { createServerAuthContext, isAuthenticatedUserId, type ServerAuthProvider } from "./server-auth";
import {
  CandidateDiagnosticConflictError, CandidateDiagnosticNotFoundError, CandidateDiagnosticValidationError,
  type createNeonCandidateDiagnosticSessionRepository
} from "../auth/neon-candidate-diagnostic-session-repository";

type Repository = Pick<ReturnType<typeof createNeonCandidateDiagnosticSessionRepository>,
  "getActiveSession" | "getLatestCompletedSession" | "startPublishedSession" | "submitAnswer" | "completeSession" | "getSession" | "abandonSession">;
function failure(status: number, code: string, message: string) { return { status, body: { error: { code, message } } }; }
function success<T>(data: T) { return { status: 200, body: { data } }; }
function mapFailure(error: unknown) {
  if (error instanceof CandidateDiagnosticValidationError) return failure(400, "invalid_request", error.message);
  if (error instanceof CandidateDiagnosticNotFoundError) return failure(404, "not_found", error.message);
  if (error instanceof CandidateDiagnosticConflictError || (error as { code?: string } | null)?.code === "23505") {
    return failure(409, "conflict", error instanceof CandidateDiagnosticConflictError ? error.message : "Un diagnostic est déjà en cours. Recharge la page.");
  }
  return failure(500, "internal_error", "Impossible de charger ou enregistrer le diagnostic. Réessaie.");
}
export function createCandidateObjectiveDiagnosticService(input: { authenticator: ServerAuthProvider; repository: Repository }) {
  const repo = input.repository;
  return {
    async getDiagnostic() {
      try {
        const auth = await createServerAuthContext(input.authenticator);
        if (!auth) return failure(401, "unauthenticated", "Connecte-toi pour accéder au diagnostic.");
        const session = await repo.getActiveSession(auth.userId) ?? await repo.getLatestCompletedSession(auth.userId);
        return success(session);
      } catch (error) { return mapFailure(error); }
    },
    async performAction(body: unknown) {
      try {
        const auth = await createServerAuthContext(input.authenticator);
        if (!auth) return failure(401, "unauthenticated", "Connecte-toi pour accéder au diagnostic.");
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new CandidateDiagnosticValidationError("Requête invalide.");
        const record = body as Record<string, unknown>;
        const action = record.action;
        const allowed = action === "start" ? ["action"] : action === "answer" ? ["action", "sessionId", "questionId", "selectedOptionId"] : ["action", "sessionId"];
        if (Object.keys(record).some(key => !allowed.includes(key))) throw new CandidateDiagnosticValidationError("Champs non autorisés.");
        if (action === "start") return success(await repo.startPublishedSession(auth.userId));
        if (!isAuthenticatedUserId(record.sessionId)) throw new CandidateDiagnosticValidationError("Identifiant de diagnostic invalide.");
        const sessionId = record.sessionId;
        if (action === "answer") {
          if (!isAuthenticatedUserId(record.questionId) || !isAuthenticatedUserId(record.selectedOptionId)) throw new CandidateDiagnosticValidationError("Identifiants de réponse invalides.");
          await repo.submitAnswer({ candidateId: auth.userId, sessionId, questionId: record.questionId, selectedOptionId: record.selectedOptionId });
          return success(await repo.getSession(auth.userId, sessionId));
        }
        if (action === "complete") {
          await repo.completeSession(auth.userId, sessionId);
          return success(await repo.getSession(auth.userId, sessionId));
        }
        if (action === "abandon") {
          await repo.abandonSession(auth.userId, sessionId);
          return success(null);
        }
        throw new CandidateDiagnosticValidationError("Action inconnue.");
      } catch (error) { return mapFailure(error); }
    }
  };
}
