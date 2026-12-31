import {createContentBetaService} from "../planning/content-beta-service";
import {createNeonContentBetaRepository} from "./neon-content-beta-repository";
import {createContentReportService} from "../planning/content-report-service";
import {createNeonContentReportRepository} from "./neon-content-report-repository";
import {createCandidateFullMockService} from "../planning/candidate-full-mock-service";
import {createNeonCandidateFullMockRepository} from "./neon-candidate-full-mock-repository";
import {createCandidateAnnaleService} from "../planning/candidate-annale-service";
import {createNeonCandidateAnnaleRepository} from "./neon-candidate-annale-repository";
import { createCandidateLessonService } from "../planning/candidate-lesson-service";
import { createNeonLessonRepository } from "./neon-lesson-repository";
import { createCandidatePhysicalPracticeService } from "../planning/candidate-physical-practice-service";
import { createNeonCandidatePhysicalPracticeRepository } from "./neon-candidate-physical-practice-repository";
import { createCandidateOralPracticeService } from "../planning/candidate-oral-practice-service";
import { createNeonCandidateOralPracticeRepository } from "./neon-candidate-oral-practice-repository";
import { createCandidateTimedPracticeService } from "../planning/candidate-timed-practice-service";
import { createNeonCandidateTimedPracticeRepository } from "./neon-candidate-timed-practice-repository";
import { createCandidateObjectiveDiagnosticService } from "../planning/candidate-objective-diagnostic-service";
import { createNeonCandidateDiagnosticSessionRepository } from "./neon-candidate-diagnostic-session-repository";
import type { Pool } from "pg";
import { createBetterAuth, type BetterAuthConfiguration } from "./create-auth";
import { createBetterAuthServerAuthProvider, type RequestHeadersProvider } from "./better-auth-provider";
import { createNeonCandidatePracticeRepository } from "./neon-candidate-practice-repository";
import { createNeonCandidateAccountRepository } from "./neon-candidate-account-repository";
import { createNeonEditorialReportRepository } from "./neon-editorial-report-repository";
import { createNeonCandidateQcmService } from "../planning/neon-candidate-qcm-service";
import { createNeonCandidateAccountService } from "../planning/neon-candidate-account-service";
import { createNeonCandidateDiagnosticRepository } from "./neon-candidate-diagnostic-repository";
import { createCandidateDiagnosticService } from "../planning/candidate-diagnostic-service";
import { createNeonCandidateDiagnosticService } from "../planning/neon-candidate-diagnostic-service";
import { createNeonCandidateProgramRepository } from "./neon-candidate-program-repository";
import { createCandidateProgramService } from "../planning/candidate-program-service";
import { createNeonEditorialQcmService } from "../planning/editorial-qcm-service";
import { createNeonEditorialAdminService } from "./neon-editorial-admin-service-factory";

/**
 * All mutable runtime objects are created for one incoming request.
 *
 * The caller owns the pool lifecycle and must pass a request-scoped pool
 * (for Cloudflare, the Hyperdrive Client-backed facade). Never cache the
 * returned object or its Better Auth instance at module scope.
 */
export function createRequestScopedServices(input: {
  pool: Pool;
  auth: BetterAuthConfiguration;
  getRequestHeaders?: RequestHeadersProvider;
}) {
  const auth = createBetterAuth(input.pool, input.auth);
  const authenticator = createBetterAuthServerAuthProvider(auth, input.getRequestHeaders);

  const candidateQcmService = createNeonCandidateQcmService({
    authenticator,
    repository: createNeonCandidatePracticeRepository(input.pool)
  });
  const candidateAccountService = createNeonCandidateAccountService({
    authenticator,
    repository: createNeonCandidateAccountRepository(input.pool)
  });
  const candidateDiagnosticRepository = createNeonCandidateDiagnosticRepository(input.pool);
  const candidateDiagnosticService = createCandidateDiagnosticService({
    authenticator,
    repository: candidateDiagnosticRepository
  });
  const candidateDiagnosticReadinessService = createNeonCandidateDiagnosticService({
    authenticator,
    repository: candidateDiagnosticRepository
  });
  const candidateProgramService = createCandidateProgramService({
    authenticator,
    repository: createNeonCandidateProgramRepository(input.pool)
  });

  const editorialAdminService = createNeonEditorialAdminService(input.pool, authenticator);

  const editorialQcmService = createNeonEditorialQcmService({
    authenticator,
    repository: createNeonEditorialReportRepository(input.pool)
  });

  return Object.freeze({
    auth,
    authenticator,
    candidateQcmService,
    candidateAccountService,
    candidateDiagnosticService,
    candidateDiagnosticReadinessService,
    candidateObjectiveDiagnosticService: createCandidateObjectiveDiagnosticService({ authenticator, repository: createNeonCandidateDiagnosticSessionRepository(input.pool) }),
    candidateLessonService: createCandidateLessonService({ authenticator, repository: createNeonLessonRepository(input.pool) }),
    candidatePhysicalPracticeService: createCandidatePhysicalPracticeService({ authenticator, repository: createNeonCandidatePhysicalPracticeRepository(input.pool) }),
    candidateOralPracticeService: createCandidateOralPracticeService({ authenticator, repository: createNeonCandidateOralPracticeRepository(input.pool) }),
    contentBetaService:createContentBetaService({authenticator,repository:createNeonContentBetaRepository(input.pool)}),
    contentReportService:createContentReportService({authenticator,repository:createNeonContentReportRepository(input.pool)}),
    candidateBetaMockService:createCandidateFullMockService({authenticator,repository:createNeonCandidateFullMockRepository(input.pool,"beta")}),
    candidateFullMockService: createCandidateFullMockService({authenticator,repository:createNeonCandidateFullMockRepository(input.pool)}),
    candidateAnnaleService: createCandidateAnnaleService({authenticator,repository:createNeonCandidateAnnaleRepository(input.pool)}),
    candidateTimedPracticeService: createCandidateTimedPracticeService({ authenticator, repository: createNeonCandidateTimedPracticeRepository(input.pool) }),
    candidateProgramService,
    editorialQcmService,
    editorialAdminService
  });
}
