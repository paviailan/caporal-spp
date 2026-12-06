import {
  ensureCandidateProfile,
  renameCandidateProfile,
  startCandidatePreparation,
  updateCandidatePreparationSettings,
  setCandidatePreparationStatus,
  type CandidateAccountRepository
} from "./candidate-account-service";
import { loadCandidateWorkspace, type CandidateWorkspaceRepository } from "./candidate-workspace";
import {
  CandidateApiValidationError,
  parseCandidateWorkspaceQuery,
  parseChangeCandidatePreparationStatusBody,
  parseEnsureCandidateProfileBody,
  parsePreparationId,
  parseRenameCandidateProfileBody,
  parseStartCandidatePreparationBody,
  parseUpdateCandidatePreparationBody
} from "./candidate-api-contract";

export interface CandidateApiAuthenticator {
  /** Must validate the server-side Auth session; never read an ID from request data. */
  getAuthenticatedUserId(): Promise<string | null>;
}

export interface CandidateApiHandlerDependencies {
  authenticator: CandidateApiAuthenticator;
  accountRepository: CandidateAccountRepository;
  workspaceRepository: CandidateWorkspaceRepository;
  now(): string;
  createPreparationId(): string;
}

export type CandidateApiResponse =
  | { status: 200 | 201; body: { data: unknown } }
  | { status: 400 | 401 | 404 | 409 | 500; body: { error: { code: string; message: string } } };

function errorResponse(status: 400 | 401 | 404 | 409 | 500, code: string, message: string): CandidateApiResponse {
  return { status, body: { error: { code, message } } };
}

function mapFailure(error: unknown): CandidateApiResponse {
  if (error instanceof CandidateApiValidationError) {
    return errorResponse(400, "invalid_request", error.message);
  }
  if (error instanceof Error) {
    if (/Weekly target must be between|Target exam date must be after|Weekly availability must have/i.test(error.message)) {
      return errorResponse(400, "invalid_request", "Les paramètres de préparation sont incohérents.");
    }
    if (/Stale .*version|version conflict|status conflict|already has an active preparation|Unique active preparation constraint|Archived preparations cannot be reactivated|update timestamp cannot move backwards|Candidate profile is required before starting/i.test(error.message)) {
      return errorResponse(409, "conflict", "La préparation a changé ou cette opération n'est plus possible. Rechargez les données puis réessayez.");
    }
    if (/not found|does not belong|does not match the authenticated user/i.test(error.message)) {
      return errorResponse(404, "not_found", "La ressource demandée est introuvable.");
    }
  }
  return errorResponse(500, "internal_error", "Une erreur interne est survenue. Réessayez ultérieurement.");
}

async function executeAuthenticated<T>(
  dependencies: CandidateApiHandlerDependencies,
  operation: (authenticatedUserId: string) => Promise<{ status: 200 | 201; data: T }>
): Promise<CandidateApiResponse> {
  try {
    const userId = await dependencies.authenticator.getAuthenticatedUserId();
    if (typeof userId !== "string" || !userId.trim() || userId !== userId.trim() || userId.length > 128) {
      return errorResponse(401, "unauthenticated", "Une session utilisateur valide est nécessaire.");
    }
    const result = await operation(userId);
    return { status: result.status, body: { data: result.data } };
  } catch (error) {
    return mapFailure(error);
  }
}

export function handleEnsureCandidateProfile(
  input: { body: unknown },
  dependencies: CandidateApiHandlerDependencies
): Promise<CandidateApiResponse> {
  return executeAuthenticated(dependencies, async authenticatedUserId => {
    const body = parseEnsureCandidateProfileBody(input.body);
    const data = await ensureCandidateProfile({
      repository: dependencies.accountRepository,
      authenticatedCandidateId: authenticatedUserId,
      displayName: body.displayName,
      createdAt: dependencies.now()
    });
    return { status: 200, data };
  });
}

export function handleRenameCandidateProfile(
  input: { body: unknown },
  dependencies: CandidateApiHandlerDependencies
): Promise<CandidateApiResponse> {
  return executeAuthenticated(dependencies, async authenticatedUserId => {
    const body = parseRenameCandidateProfileBody(input.body);
    const data = await renameCandidateProfile({
      repository: dependencies.accountRepository,
      authenticatedCandidateId: authenticatedUserId,
      displayName: body.displayName,
      expectedVersion: body.expectedVersion,
      updatedAt: dependencies.now()
    });
    return { status: 200, data };
  });
}

export function handleStartCandidatePreparation(
  input: { body: unknown },
  dependencies: CandidateApiHandlerDependencies
): Promise<CandidateApiResponse> {
  return executeAuthenticated(dependencies, async authenticatedUserId => {
    const body = parseStartCandidatePreparationBody(input.body);
    const data = await startCandidatePreparation({
      repository: dependencies.accountRepository,
      authenticatedCandidateId: authenticatedUserId,
      preparation: {
        id: dependencies.createPreparationId(),
        ...body,
        createdAt: dependencies.now()
      }
    });
    return { status: 201, data };
  });
}

export function handleUpdateCandidatePreparation(
  input: { preparationId: unknown; body: unknown },
  dependencies: CandidateApiHandlerDependencies
): Promise<CandidateApiResponse> {
  return executeAuthenticated(dependencies, async authenticatedUserId => {
    const preparationId = parsePreparationId(input.preparationId);
    const body = parseUpdateCandidatePreparationBody(input.body);
    const data = await updateCandidatePreparationSettings({
      repository: dependencies.accountRepository,
      authenticatedCandidateId: authenticatedUserId,
      preparationId,
      expectedVersion: body.expectedVersion,
      updatedAt: dependencies.now(),
      patch: body.patch
    });
    return { status: 200, data };
  });
}

export function handleChangeCandidatePreparationStatus(
  input: { preparationId: unknown; body: unknown },
  dependencies: CandidateApiHandlerDependencies
): Promise<CandidateApiResponse> {
  return executeAuthenticated(dependencies, async authenticatedUserId => {
    const preparationId = parsePreparationId(input.preparationId);
    const body = parseChangeCandidatePreparationStatusBody(input.body);
    const data = await setCandidatePreparationStatus({
      repository: dependencies.accountRepository,
      authenticatedCandidateId: authenticatedUserId,
      preparationId,
      expectedVersion: body.expectedVersion,
      updatedAt: dependencies.now(),
      status: body.status
    });
    return { status: 200, data };
  });
}

export function handleGetCandidateWorkspace(
  input: { query: unknown },
  dependencies: CandidateApiHandlerDependencies
): Promise<CandidateApiResponse> {
  return executeAuthenticated(dependencies, async authenticatedUserId => {
    const query = parseCandidateWorkspaceQuery(input.query);
    const data = await loadCandidateWorkspace({
      repository: dependencies.workspaceRepository,
      authenticatedCandidateId: authenticatedUserId,
      recentExamLimit: query.recentExamLimit
    });
    return { status: 200, data };
  });
}
