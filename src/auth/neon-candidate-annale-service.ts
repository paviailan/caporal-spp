import {authPool} from "./auth";
import {betterAuthServerAuthProvider} from "./server-auth-provider";
import {createCandidateAnnaleService} from "../planning/candidate-annale-service";
import {createNeonCandidateAnnaleRepository} from "./neon-candidate-annale-repository";
export const neonCandidateAnnaleService=createCandidateAnnaleService({authenticator:betterAuthServerAuthProvider,repository:createNeonCandidateAnnaleRepository(authPool)});
