import {authPool} from "./auth";
import {betterAuthServerAuthProvider} from "./server-auth-provider";
import {createCandidatePhysicalPracticeService} from "../planning/candidate-physical-practice-service";
import {createNeonCandidatePhysicalPracticeRepository} from "./neon-candidate-physical-practice-repository";
export const neonCandidatePhysicalPracticeService=createCandidatePhysicalPracticeService({authenticator:betterAuthServerAuthProvider,repository:createNeonCandidatePhysicalPracticeRepository(authPool)});
