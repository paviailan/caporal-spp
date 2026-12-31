import {authPool} from "./auth";
import {betterAuthServerAuthProvider} from "./server-auth-provider";
import {createCandidateFullMockService} from "../planning/candidate-full-mock-service";
import {createNeonCandidateFullMockRepository} from "./neon-candidate-full-mock-repository";
export const neonCandidateBetaMockService=createCandidateFullMockService({authenticator:betterAuthServerAuthProvider,repository:createNeonCandidateFullMockRepository(authPool,"beta")});
