import {authPool} from "./auth";
import {betterAuthServerAuthProvider} from "./server-auth-provider";
import {createContentReportService} from "../planning/content-report-service";
import {createNeonContentReportRepository} from "./neon-content-report-repository";
export const neonContentReportService=createContentReportService({authenticator:betterAuthServerAuthProvider,repository:createNeonContentReportRepository(authPool)});
