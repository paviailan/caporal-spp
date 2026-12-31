import { authPool } from "./auth";
import { betterAuthServerAuthProvider } from "./server-auth-provider";
import { createCandidateOralPracticeService } from "../planning/candidate-oral-practice-service";
import { createNeonCandidateOralPracticeRepository } from "./neon-candidate-oral-practice-repository";
export const neonCandidateOralPracticeService=createCandidateOralPracticeService({authenticator:betterAuthServerAuthProvider,repository:createNeonCandidateOralPracticeRepository(authPool)});
