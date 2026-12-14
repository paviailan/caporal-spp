import { authPool } from "./auth";
import { betterAuthServerAuthProvider } from "./server-auth-provider";
import { createNeonCandidatePracticeRepository } from "./neon-candidate-practice-repository";
import { createNeonCandidateQcmService } from "../planning/neon-candidate-qcm-service";
import { createNeonCandidateAccountRepository } from "./neon-candidate-account-repository";
import { createNeonCandidateAccountService } from "../planning/neon-candidate-account-service";
import { createNeonCandidateDiagnosticRepository } from "./neon-candidate-diagnostic-repository";
import { createCandidateDiagnosticService } from "../planning/candidate-diagnostic-service";
export const neonCandidateQcmService = createNeonCandidateQcmService({
  authenticator: betterAuthServerAuthProvider, repository: createNeonCandidatePracticeRepository(authPool)
});
export const neonCandidateAccountService = createNeonCandidateAccountService({
  authenticator: betterAuthServerAuthProvider, repository: createNeonCandidateAccountRepository(authPool)
});

export const neonCandidateDiagnosticService = createCandidateDiagnosticService({
  authenticator: betterAuthServerAuthProvider,
  repository: createNeonCandidateDiagnosticRepository(authPool)
});
