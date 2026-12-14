import { authPool } from "./auth";
import { betterAuthServerAuthProvider } from "./server-auth-provider";
import { createNeonCandidateProgramRepository } from "./neon-candidate-program-repository";
import { createCandidateProgramService } from "../planning/candidate-program-service";
export const neonCandidateProgramService = createCandidateProgramService({
  authenticator: betterAuthServerAuthProvider,
  repository: createNeonCandidateProgramRepository(authPool)
});
