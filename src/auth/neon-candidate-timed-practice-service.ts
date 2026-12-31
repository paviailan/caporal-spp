import { authPool } from "./auth";
import { betterAuthServerAuthProvider } from "./server-auth-provider";
import { createCandidateTimedPracticeService } from "../planning/candidate-timed-practice-service";
import { createNeonCandidateTimedPracticeRepository } from "./neon-candidate-timed-practice-repository";
export const neonCandidateTimedPracticeService = createCandidateTimedPracticeService({
  authenticator: betterAuthServerAuthProvider, repository: createNeonCandidateTimedPracticeRepository(authPool)
});
