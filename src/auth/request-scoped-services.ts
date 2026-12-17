import type { Pool } from "pg";
import { createBetterAuth, type BetterAuthConfiguration } from "./create-auth";
import { createBetterAuthServerAuthProvider, type RequestHeadersProvider } from "./better-auth-provider";
import { createNeonCandidatePracticeRepository } from "./neon-candidate-practice-repository";
import { createNeonCandidateAccountRepository } from "./neon-candidate-account-repository";
import { createNeonCandidateDiagnosticRepository } from "./neon-candidate-diagnostic-repository";
import { createNeonCandidateDiagnosticBankRepository } from "./neon-candidate-diagnostic-bank-repository";
import { createNeonCandidateDiagnosticSessionRepository } from "./neon-candidate-diagnostic-session-repository";
import { createNeonEditorialReportRepository } from "./neon-editorial-report-repository";
import { createNeonCandidateQcmService } from "../planning/neon-candidate-qcm-service";
import { createNeonCandidateAccountService } from "../planning/neon-candidate-account-service";
import { createNeonCandidateDiagnosticService } from "../planning/neon-candidate-diagnostic-service";
import { createNeonCandidateDiagnosticSessionService } from "../planning/neon-candidate-diagnostic-session-service";
import { createNeonEditorialQcmService } from "../planning/editorial-qcm-service";
import { createNeonEditorialAdminService } from "./neon-editorial-admin-service-factory";
export function createRequestScopedServices(input: { pool: Pool; auth: BetterAuthConfiguration; getRequestHeaders?: RequestHeadersProvider }) {
  const auth = createBetterAuth(input.pool, input.auth);
  const authenticator = createBetterAuthServerAuthProvider(auth, input.getRequestHeaders);
  const candidateQcmService = createNeonCandidateQcmService({ authenticator, repository: createNeonCandidatePracticeRepository(input.pool) });
  const candidateAccountService = createNeonCandidateAccountService({ authenticator, repository: createNeonCandidateAccountRepository(input.pool) });
  const candidateDiagnosticRepository = createNeonCandidateDiagnosticRepository(input.pool);
  const candidateDiagnosticService = createNeonCandidateDiagnosticService({ authenticator, repository: candidateDiagnosticRepository });
  const candidateDiagnosticSessionService = createNeonCandidateDiagnosticSessionService({ authenticator, readinessService: candidateDiagnosticService, bankRepository: createNeonCandidateDiagnosticBankRepository(input.pool), sessionRepository: createNeonCandidateDiagnosticSessionRepository(input.pool) });
  const editorialAdminService = createNeonEditorialAdminService(input.pool, authenticator);
  const editorialQcmService = createNeonEditorialQcmService({ authenticator, repository: createNeonEditorialReportRepository(input.pool) });
  return Object.freeze({ auth, authenticator, candidateQcmService, candidateAccountService, candidateDiagnosticService, candidateDiagnosticSessionService, editorialQcmService, editorialAdminService });
}
