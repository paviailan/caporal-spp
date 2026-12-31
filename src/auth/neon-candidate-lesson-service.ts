import {authPool} from "./auth";
import {betterAuthServerAuthProvider} from "./server-auth-provider";
import {createCandidateLessonService} from "../planning/candidate-lesson-service";
import {createNeonLessonRepository} from "./neon-lesson-repository";
export const neonCandidateLessonService=createCandidateLessonService({authenticator:betterAuthServerAuthProvider,repository:createNeonLessonRepository(authPool)});
