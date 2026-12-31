import {authPool} from "./auth";
import {betterAuthServerAuthProvider} from "./server-auth-provider";
import {createContentBetaService} from "../planning/content-beta-service";
import {createNeonContentBetaRepository} from "./neon-content-beta-repository";
export const neonContentBetaService=createContentBetaService({authenticator:betterAuthServerAuthProvider,repository:createNeonContentBetaRepository(authPool)});
