import { createServerAuthContext, type ServerAuthProvider } from "./server-auth";
import type { CandidateDiagnosticBankRepository } from "../auth/neon-candidate-diagnostic-bank-repository";
import type { CandidateDiagnosticSessionRepository } from "../auth/neon-candidate-diagnostic-session-repository";
import type { ExamTrack } from "./types";
import { buildDiagnosticQuestionSet } from "./diagnostic-session";

type Result =
  | { status: 200 | 201; body: { data: unknown } }
  | { status: 400 | 401 | 404 | 409 | 500; body: { error: { code: string; message: string } } };
function fail(status: 400 | 401 | 404 | 409 | 500, code: string, message: string): Result {
  return { status, body: { error: { code, message } } };
}
function track(value: unknown): ExamTrack | null {
  return value === "external-classic" || value === "external-spv" ? value : null;
}
function sessionId(value: unknown): string | null {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) ? value : null;
}
function parseAnswer(body: unknown): { questionId: string; selectedOptionId: string } | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const value = body as Record<string, unknown>;
  if (Object.keys(value).some(key => !["questionId", "selectedOptionId"].includes(key))) return null;
  if (typeof value.questionId !== "string" || !/^[0-9a-f-]{36}$/i.test(value.questionId)
    || typeof value.selectedOptionId !== "string" || !/^[0-9a-f-]{36}$/i.test(value.selectedOptionId)) return null;
  return { questionId: value.questionId, selectedOptionId: value.selectedOptionId };
}
function mapError(error: unknown): Result {
  const name = error instanceof Error ? error.constructor.name : "";
  if (name === "CandidateDiagnosticValidationError") return fail(400, "invalid_request", (error as Error).message);
  if (name === "CandidateDiagnosticNotFoundError") return fail(404, "not_found", "Diagnostic introuvable.");
  if (name === "CandidateDiagnosticConflictError" || (error && typeof error === "object" && "code" in error && (error as { code?: unknown }).code === "23505")) return fail(409, "conflict", name === "CandidateDiagnosticConflictError" ? (error as Error).message : "Un diagnostic est déjà actif pour ce compte.");
  return fail(500, "internal_error", "Impossible de traiter le diagnostic pour le moment.");
}
export interface CandidateDiagnosticSessionRepository {
  startSession(candidateId: string, track: ExamTrack, questions: import("./diagnostic-session").DiagnosticQuestionCandidate[]): Promise<unknown>;
  getActiveSession(candidateId: string): Promise<unknown | null>;
  getSession(candidateId: string, sessionId: string): Promise<unknown>;
  submitAnswer(input: { candidateId: string; sessionId: string; questionId: string; selectedOptionId: string }): Promise<unknown>;
  completeSession(candidateId: string, sessionId: string): Promise<unknown>;
  abandonSession(candidateId: string, sessionId: string): Promise<void>;
}
export function createNeonCandidateDiagnosticSessionService(input: {
  authenticator: ServerAuthProvider;
  readinessService: { getReadiness(track: unknown): Promise<{ status: number; body: { data?: { ready?: boolean }; error?: { message?: string } } }> };
  bankRepository: CandidateDiagnosticBankRepository;
  sessionRepository: CandidateDiagnosticSessionRepository;
}) {
  async function execute(operation: (candidateId: string) => Promise<{ status?: 200 | 201; data: unknown }>): Promise<Result> {
    try {
      const auth = await createServerAuthContext(input.authenticator);
      if (!auth) return fail(401, "unauthenticated", "Connectez-vous pour accéder à votre diagnostic.");
      const result = await operation(auth.userId);
      return { status: result.status ?? 200, body: { data: result.data } };
    } catch (error) { return mapError(error); }
  }
  return {
    async getActiveSession(): Promise<Result> {
      return execute(async candidateId => ({ data: await input.sessionRepository.getActiveSession(candidateId) }));
    },
    async getSession(id: unknown): Promise<Result> {
      const parsed = sessionId(id);
      if (!parsed) return fail(400, "invalid_session_id", "Identifiant de diagnostic invalide.");
      return execute(async candidateId => ({ data: await input.sessionRepository.getSession(candidateId, parsed) }));
    },
    async startSession(trackValue: unknown): Promise<Result> {
      const examTrack = track(trackValue);
      if (!examTrack) return fail(400, "invalid_track", "La voie de concours est invalide.");
      return execute(async candidateId => {
        const active = await input.sessionRepository.getActiveSession(candidateId);
        if (active) return { status: 200, data: active };
        const readiness = await input.readinessService.getReadiness(examTrack);
        if (readiness.status !== 200 || !readiness.body.data?.ready) {
          throw Object.assign(new Error(readiness.body.error?.message ?? "La banque de questions n'est pas encore suffisamment complète pour lancer le diagnostic."), { name: "CandidateDiagnosticConflictError" });
        }
        const questions = await input.bankRepository.listPublishedQuestions(examTrack);
        const selected = buildDiagnosticQuestionSet(examTrack, questions, 40);
        if (selected.length < 1) throw Object.assign(new Error("Aucune question publiée n'est disponible."), { name: "CandidateDiagnosticConflictError" });
        const fullSnapshot = new Map(questions.map(question => [question.id, question]));
        const snapshot = selected.map(item => fullSnapshot.get(item.questionId)!).filter(Boolean);
        return { status: 201, data: await input.sessionRepository.startSession(candidateId, examTrack, snapshot) };
      });
    },
    async submitAnswer(id: unknown, body: unknown): Promise<Result> {
      const parsedId = sessionId(id);
      const answer = parseAnswer(body);
      if (!parsedId || !answer) return fail(400, "invalid_request", "La session et la réponse doivent être valides.");
      return execute(async candidateId => ({
        data: await input.sessionRepository.submitAnswer({ candidateId, sessionId: parsedId, ...answer })
      }));
    },
    async completeSession(id: unknown): Promise<Result> {
      const parsed = sessionId(id);
      if (!parsed) return fail(400, "invalid_session_id", "Identifiant de diagnostic invalide.");
      return execute(async candidateId => ({ data: await input.sessionRepository.completeSession(candidateId, parsed) }));
    },
    async abandonSession(id: unknown): Promise<Result> {
      const parsed = sessionId(id);
      if (!parsed) return fail(400, "invalid_session_id", "Identifiant de diagnostic invalide.");
      return execute(async candidateId => {
        await input.sessionRepository.abandonSession(candidateId, parsed);
        return { data: { abandoned: true } };
      });
    }
  };
}
