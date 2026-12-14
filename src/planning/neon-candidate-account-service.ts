import { randomUUID } from "node:crypto";
import { createServerAuthContext, type ServerAuthProvider } from "./server-auth";
import { CandidateApiValidationError, parseEnsureCandidateProfileBody, parseStartCandidatePreparationBody } from "./candidate-api-contract";
import { completeCandidateOnboarding, type CandidateAccountRepository } from "./candidate-account-service";

type ServiceResponse =
  | { status: 200 | 201; body: { data: unknown } }
  | { status: 400 | 401 | 409 | 500; body: { error: { code: string; message: string } } };
function failure(status: 400 | 401 | 409 | 500, code: string, message: string): ServiceResponse {
  return { status, body: { error: { code, message } } };
}
function mapFailure(error: unknown): ServiceResponse {
  if (error instanceof CandidateApiValidationError) return failure(400, "invalid_request", error.message);
  if (error instanceof Error && /already has an active preparation|Unique active preparation constraint|version conflict/i.test(error.message)) {
    return failure(409, "conflict", "Un parcours de préparation est déjà actif. Rechargez votre espace candidat.");
  }
  if (error instanceof Error && /Target exam date|Weekly target|Weekly availability|Display name/i.test(error.message)) {
    return failure(400, "invalid_request", "Vérifiez les informations de votre préparation.");
  }
  return failure(500, "internal_error", "Une erreur interne est survenue. Réessayez ultérieurement.");
}
export function createNeonCandidateAccountService(input: {
  authenticator: ServerAuthProvider;
  repository: CandidateAccountRepository;
}) {
  return {
    async getOnboarding(): Promise<ServiceResponse> {
      try {
        const auth = await createServerAuthContext(input.authenticator);
        if (!auth) return failure(401, "unauthenticated", "Connectez-vous pour configurer votre préparation.");
        const data = await input.repository.withCandidateTransaction(auth.userId, async transaction => {
          const profile = await transaction.getProfile();
          const preparations = await transaction.listPreparations();
          return { profile, activePreparation: preparations.find(item => item.status === "active") ?? null };
        });
        return { status: 200, body: { data } };
      } catch (error) { return mapFailure(error); }
    },
    async completeOnboarding(body: unknown): Promise<ServiceResponse> {
      try {
        const auth = await createServerAuthContext(input.authenticator);
        if (!auth) return failure(401, "unauthenticated", "Connectez-vous pour configurer votre préparation.");
        if (!body || typeof body !== "object" || Array.isArray(body)) {
          throw new CandidateApiValidationError("body must be a JSON object");
        }
        const record = body as Record<string, unknown>;
        const profile = parseEnsureCandidateProfileBody({ displayName: record.displayName });
        const preparation = parseStartCandidatePreparationBody(
          Object.fromEntries(Object.entries(record).filter(([key]) => key !== "displayName"))
        );
        const now = new Date().toISOString();
        const data = await completeCandidateOnboarding({
          repository: input.repository,
          authenticatedCandidateId: auth.userId,
          displayName: profile.displayName,
          createdAt: now,
          preparation: { id: randomUUID(), ...preparation, createdAt: now }
        });
        return { status: 201, body: { data } };
      } catch (error) { return mapFailure(error); }
    }
  };
}
