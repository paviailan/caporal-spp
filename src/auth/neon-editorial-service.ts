import { authPool } from "./auth";
import { betterAuthServerAuthProvider } from "./server-auth-provider";
import { createNeonEditorialReportRepository } from "./neon-editorial-report-repository";
import { createNeonEditorialQcmService } from "../planning/editorial-qcm-service";

/** Server-only singleton service backed by the Better Auth Neon pool. */
export const neonEditorialQcmService = createNeonEditorialQcmService({
  authenticator: betterAuthServerAuthProvider,
  repository: createNeonEditorialReportRepository(authPool)
});
