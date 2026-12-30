import { authPool } from "./auth";
import { betterAuthServerAuthProvider } from "./server-auth-provider";
import { createNeonCandidateDiagnosticRepository } from "./neon-candidate-diagnostic-repository";
import { createCandidateDiagnosticService } from "../planning/candidate-diagnostic-service";
import { createNeonCandidateDiagnosticService } from "../planning/neon-candidate-diagnostic-service";
const candidateDiagnosticRepository = createNeonCandidateDiagnosticRepository(authPool);

export const neonCandidateDiagnosticService = createCandidateDiagnosticService({
  authenticator: betterAuthServerAuthProvider,
  repository: candidateDiagnosticRepository
});

export const neonCandidateDiagnosticReadinessService = createNeonCandidateDiagnosticService({
  authenticator: betterAuthServerAuthProvider,
  repository: candidateDiagnosticRepository
});

import { createCandidateObjectiveDiagnosticService } from "../planning/candidate-objective-diagnostic-service";
import { createNeonCandidateDiagnosticSessionRepository } from "./neon-candidate-diagnostic-session-repository";
export const neonCandidateObjectiveDiagnosticService = createCandidateObjectiveDiagnosticService({
  authenticator: betterAuthServerAuthProvider,
  repository: createNeonCandidateDiagnosticSessionRepository(authPool)
});
