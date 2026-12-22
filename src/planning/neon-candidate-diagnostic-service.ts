import { createServerAuthContext, type ServerAuthProvider } from "./server-auth";
import { getTrackPedagogicalCatalog } from "./catalog";
import { buildDiagnosticReadiness } from "./diagnostic-readiness";
import { buildDiagnosticBlueprint } from "./diagnostic-blueprint";
import type { CandidateDiagnosticReadinessRepository } from "../auth/neon-candidate-diagnostic-repository";
import type { ExamTrack } from "./types";

type Response =
  | { status: 200; body: { data: ReturnType<typeof buildDiagnosticReadiness> & {
      objectiveBlueprint: ReturnType<typeof buildDiagnosticBlueprint>;
      chapterReadinessReady: boolean;
      objectiveReadinessReady: boolean;
    } } }
  | { status: 400 | 401 | 409 | 500; body: { error: { code: string; message: string } } };
function failure(status: 400 | 401 | 409 | 500, code: string, message: string): Response {
  return { status, body: { error: { code, message } } };
}
function parseTrack(value: unknown): ExamTrack | null {
  return value === "external-classic" || value === "external-spv" ? value : null;
}
export function createNeonCandidateDiagnosticService(input: {
  authenticator: ServerAuthProvider;
  repository: CandidateDiagnosticReadinessRepository;
}) {
  return {
    async getReadiness(trackValue: unknown): Promise<Response> {
      const track = parseTrack(trackValue);
      if (!track) return failure(400, "invalid_track", "La voie de concours demandée est invalide.");
      try {
        const auth = await createServerAuthContext(input.authenticator);
        if (!auth) return failure(401, "unauthenticated", "Connectez-vous pour consulter votre diagnostic.");
        const snapshot = await input.repository.getSnapshot(auth.userId, track);
        if (!snapshot.activePreparationTrack) {
          return failure(409, "preparation_required", "Configurez d'abord votre préparation candidat.");
        }
        if (snapshot.activePreparationTrack !== track) {
          return failure(409, "track_mismatch", "Le diagnostic doit correspondre à votre préparation active.");
        }
        const catalog = getTrackPedagogicalCatalog(track);
        const readiness = buildDiagnosticReadiness(catalog, snapshot.publishedQuestionCounts);
        const objectiveBlueprint = buildDiagnosticBlueprint(catalog, snapshot.publishedQuestionCountsByObjective);
        const chapterReadinessReady = readiness.ready;
        const objectiveReadinessReady = objectiveBlueprint.ready;
        return {
          status: 200,
          body: {
            data: {
              ...readiness,
              ready: chapterReadinessReady && objectiveReadinessReady,
              chapterReadinessReady,
              objectiveReadinessReady,
              objectiveBlueprint
            }
          }
        };
      } catch {
        return failure(500, "internal_error", "Impossible de vérifier la couverture du diagnostic pour le moment.");
      }
    }
  };
}
