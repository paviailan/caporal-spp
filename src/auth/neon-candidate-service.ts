import { authPool } from "./auth";
import { betterAuthServerAuthProvider } from "./server-auth-provider";
import { createNeonCandidatePracticeRepository } from "./neon-candidate-practice-repository";
import { createNeonCandidateQcmService } from "../planning/neon-candidate-qcm-service";

/** Server-only singleton candidate QCM service backed by Neon and Better Auth. */
export const neonCandidateQcmService = createNeonCandidateQcmService({
  authenticator: betterAuthServerAuthProvider,
  repository: createNeonCandidatePracticeRepository(authPool)
});
