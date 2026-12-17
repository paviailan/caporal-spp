import { createServerAuthContext, type ServerAuthProvider } from "./server-auth";
import type { CandidateAccountRepository } from "./candidate-account-service";
import { CandidateProgramProposalConflictError, CandidateProgramProposalNotFoundError, type CandidateProgramProposalRepository } from "../auth/neon-candidate-program-proposal-repository";
import { getProgramChapters } from "./catalog";
import { generateInitialProgram } from "./program";

type Response =
  | { status: 200 | 201; body: { data: unknown } }
  | { status: 400 | 401 | 404 | 409 | 500; body: { error: { code: string; message: string } } };
function failure(status: 400 | 401 | 404 | 409 | 500, code: string, message: string): Response {
  return { status, body: { error: { code, message } } };
}
function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function mapError(error: unknown): Response {
  if (error instanceof CandidateProgramProposalNotFoundError) return failure(404, "not_found", error.message);
  if (error instanceof CandidateProgramProposalConflictError) return failure(409, "conflict", error.message);
  return failure(500, "internal_error", "Impossible de traiter votre programme pour le moment.");
}
export function createCandidateProgramProposalService(input: {
  authenticator: ServerAuthProvider;
  accountRepository: CandidateAccountRepository;
  proposalRepository: CandidateProgramProposalRepository;
  now?: () => Date;
}) {
  const now = input.now ?? (() => new Date());
  async function authenticated<T>(operation: (candidateId: string) => Promise<Response>): Promise<Response> {
    try {
      const auth = await createServerAuthContext(input.authenticator);
      if (!auth) return failure(401, "unauthenticated", "Connectez-vous pour accéder à votre programme.");
      return await operation(auth.userId);
    } catch (error) { return mapError(error); }
  }
  return {
    async getLatestProposal(): Promise<Response> {
      return authenticated(async candidateId => ({
        status: 200,
        body: { data: await input.proposalRepository.getLatestProposal(candidateId) }
      }));
    },
    async generateProposal(): Promise<Response> {
      return authenticated(async candidateId => {
        const preparation = await input.accountRepository.withCandidateTransaction(candidateId, async transaction => {
          const profile = await transaction.getProfile();
          if (!profile || profile.id !== candidateId || profile.authUserId !== candidateId) return null;
          return (await transaction.listPreparations()).find(item => item.status === "active") ?? null;
        });
        if (!preparation) return failure(409, "preparation_required", "Configurez d'abord votre préparation au concours.");
        if (!preparation.targetExamDate) return failure(409, "exam_date_required", "Ajoutez une date prévisionnelle de concours avant de générer votre programme.");
        const today = now().toISOString().slice(0, 10);
        if (preparation.targetExamDate <= today) return failure(409, "exam_date_elapsed", "La date prévisionnelle du concours doit être dans le futur. Actualisez votre préparation.");
        const diagnostic = await input.proposalRepository.getLatestCompletedDiagnostic(candidateId, preparation.track);
        if (!diagnostic) return failure(409, "diagnostic_required", "Terminez votre diagnostic initial avant de générer votre programme.");
        if (diagnostic.result.track !== preparation.track) return failure(409, "diagnostic_track_mismatch", "Le diagnostic ne correspond pas à votre voie de concours.");
        const program = generateInitialProgram({
          track: preparation.track,
          startDate: today,
          examDate: preparation.targetExamDate,
          planVersion: preparation.version,
          availability: preparation.weeklyAvailability,
          weeklyTargetMinutes: preparation.weeklyTargetMinutes,
          chapters: getProgramChapters(preparation.track),
          initialDiagnostic: diagnostic.result
        });
        const proposal = await input.proposalRepository.createProposal({
          candidateId,
          preparationId: preparation.id,
          preparationVersion: preparation.version,
          diagnosticSessionId: diagnostic.id,
          track: preparation.track,
          program
        });
        return { status: 201, body: { data: proposal } };
      });
    },
    async approveProposal(proposalId: unknown): Promise<Response> {
      if (!isUuid(proposalId)) return failure(400, "invalid_proposal_id", "Identifiant de proposition invalide.");
      return authenticated(async candidateId => ({
        status: 200,
        body: { data: await input.proposalRepository.approveProposal(candidateId, proposalId) }
      }));
    }
  };
}
