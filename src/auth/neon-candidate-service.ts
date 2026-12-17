import { authPool } from "./auth";
import { betterAuthServerAuthProvider } from "./server-auth-provider";
import { createNeonCandidatePracticeRepository } from "./neon-candidate-practice-repository";
import { createNeonCandidateQcmService } from "../planning/neon-candidate-qcm-service";
import { createNeonCandidateAccountRepository } from "./neon-candidate-account-repository";
import { createNeonCandidateAccountService } from "../planning/neon-candidate-account-service";
import { createNeonCandidateDiagnosticRepository } from "./neon-candidate-diagnostic-repository";
import { createNeonCandidateDiagnosticService } from "../planning/neon-candidate-diagnostic-service";
import { createNeonCandidateDiagnosticBankRepository } from "./neon-candidate-diagnostic-bank-repository";
import { createNeonCandidateDiagnosticSessionRepository } from "./neon-candidate-diagnostic-session-repository";
import { createNeonCandidateDiagnosticSessionService } from "../planning/neon-candidate-diagnostic-session-service";
import { createNeonCandidateProgramProposalRepository } from "./neon-candidate-program-proposal-repository";
import { createCandidateProgramProposalService } from "../planning/candidate-program-proposal-service";
export const neonCandidateQcmService = createNeonCandidateQcmService({
  authenticator: betterAuthServerAuthProvider, repository: createNeonCandidatePracticeRepository(authPool)
});
export const neonCandidateAccountService = createNeonCandidateAccountService({
  authenticator: betterAuthServerAuthProvider, repository: createNeonCandidateAccountRepository(authPool)
});

export const neonCandidateDiagnosticService = createNeonCandidateDiagnosticService({
  authenticator: betterAuthServerAuthProvider, repository: createNeonCandidateDiagnosticRepository(authPool)
});

export const neonCandidateDiagnosticSessionService = createNeonCandidateDiagnosticSessionService({
  authenticator: betterAuthServerAuthProvider,
  readinessService: neonCandidateDiagnosticService,
  bankRepository: createNeonCandidateDiagnosticBankRepository(authPool),
  sessionRepository: createNeonCandidateDiagnosticSessionRepository(authPool)
});

export const neonCandidateProgramProposalService = createCandidateProgramProposalService({
  authenticator: betterAuthServerAuthProvider,
  accountRepository: createNeonCandidateAccountRepository(authPool),
  proposalRepository: createNeonCandidateProgramProposalRepository(authPool)
});
