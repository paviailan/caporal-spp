import { authPool } from "./auth";
import { betterAuthServerAuthProvider } from "./server-auth-provider";
import { createNeonCandidateDiagnosticRepository } from "./neon-candidate-diagnostic-repository";
import { createCandidateDiagnosticService } from "../planning/candidate-diagnostic-service";
export const neonCandidateDiagnosticService = createCandidateDiagnosticService({
  authenticator: betterAuthServerAuthProvider,
  repository: createNeonCandidateDiagnosticRepository(authPool)
});
