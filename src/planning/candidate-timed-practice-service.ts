import { createServerAuthContext, isAuthenticatedUserId, type ServerAuthProvider } from "./server-auth";
import { TimedPracticeError, type TimedPracticeAction, type createNeonCandidateTimedPracticeRepository } from "../auth/neon-candidate-timed-practice-repository";
type Repo = Pick<ReturnType<typeof createNeonCandidateTimedPracticeRepository>, "workspace">;
function failure(status: number, message: string) { return { status, body: { error: { message } } }; }
export function parseTimedPracticeAction(body: unknown): TimedPracticeAction {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new TimedPracticeError(400,"Requête invalide.");
  const b = body as Record<string, unknown>;
  const exact = (keys: string[]) => Object.keys(b).length === keys.length && keys.every(k => Object.hasOwn(b,k));
  if (b.action === "start" && exact(["action","subject"]) && (b.subject === "reading" || b.subject === "specialty")) return { action: b.action, subject: b.subject };
  if (b.action === "submit" && exact(["action","sessionId"]) && isAuthenticatedUserId(b.sessionId)) return { action: b.action, sessionId: b.sessionId };
  if (b.action === "answer" && exact(["action","sessionId","questionId","selectedOptionId"]) && isAuthenticatedUserId(b.sessionId) && isAuthenticatedUserId(b.questionId) && isAuthenticatedUserId(b.selectedOptionId))
    return { action: b.action, sessionId: b.sessionId, questionId: b.questionId, selectedOptionId: b.selectedOptionId };
  throw new TimedPracticeError(400,"Action ou champs non autorisés.");
}
export function createCandidateTimedPracticeService(input: { authenticator: ServerAuthProvider; repository: Repo }) {
  async function handle(action?: { body: unknown }) {
    try {
      const auth = await createServerAuthContext(input.authenticator);
      if (!auth) return failure(401,"Connecte-toi pour accéder aux entraînements.");
      const data = await input.repository.workspace(auth.userId, action ? parseTimedPracticeAction(action.body) : undefined);
      return { status: 200, body: { data } };
    } catch (error) {
      if (error instanceof TimedPracticeError) return failure(error.status,error.message);
      return failure(500,"Entraînement momentanément indisponible. Réessaie.");
    }
  }
  return { getWorkspace: () => handle(), performAction: (body: unknown) => handle({ body }) };
}
