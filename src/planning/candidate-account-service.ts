import {
  changeCandidatePreparationStatus,
  createCandidatePreparation,
  createCandidateProfile,
  updateCandidateDisplayName,
  updateCandidatePreparation,
  type CandidatePreparation,
  type CandidatePreparationPatch,
  type CandidateProfile,
  type PreparationStatus
} from "./candidate-account";

export interface CandidateAccountTransaction {
  getProfile(): Promise<CandidateProfile | null>;
  insertProfile(profile: CandidateProfile): Promise<void>;
  updateProfile(profile: CandidateProfile, expectedVersion: number): Promise<void>;
  listPreparations(): Promise<CandidatePreparation[]>;
  insertPreparation(preparation: CandidatePreparation): Promise<void>;
  updatePreparation(preparation: CandidatePreparation, expectedVersion: number): Promise<void>;
}

export interface CandidateAccountRepository {
  /** Must derive row scope from the authenticated user and run the callback atomically. */
  withCandidateTransaction<T>(
    authenticatedCandidateId: string,
    operation: (transaction: CandidateAccountTransaction) => Promise<T>
  ): Promise<T>;
}

/**
 * Persists profile/preparation changes through a transactional repository.
 * authenticatedCandidateId must come from the server-validated Auth session.
 */
/** Creates profile and first preparation in one atomic candidate-scoped transaction. */
export async function completeCandidateOnboarding(input: {
  repository: CandidateAccountRepository;
  authenticatedCandidateId: string;
  displayName: string;
  createdAt: string;
  preparation: {
    id: string;
    track: CandidatePreparation["track"];
    createdAt: string;
    targetExamDate?: string;
    weeklyAvailability: CandidatePreparation["weeklyAvailability"];
    weeklyTargetMinutes: number;
    physicalPreparationEnabled?: boolean;
  };
}): Promise<{ profile: CandidateProfile; preparation: CandidatePreparation }> {
  assertAuthenticatedId(input.authenticatedCandidateId);
  return input.repository.withCandidateTransaction(input.authenticatedCandidateId, async transaction => {
    let profile = await transaction.getProfile();
    if (profile && (profile.id !== input.authenticatedCandidateId || profile.authUserId !== input.authenticatedCandidateId)) {
      throw new Error("Stored profile does not belong to the authenticated user");
    }
    if (!profile) {
      profile = createCandidateProfile({
        id: input.authenticatedCandidateId,
        authUserId: input.authenticatedCandidateId,
        displayName: input.displayName,
        createdAt: input.createdAt
      });
      await transaction.insertProfile(profile);
    }
    const existing = await transaction.listPreparations();
    const preparation = createCandidatePreparation({ ...input.preparation, candidateId: input.authenticatedCandidateId }, existing);
    await transaction.insertPreparation(preparation);
    return { profile, preparation };
  });
}

export async function ensureCandidateProfile(input: {
  repository: CandidateAccountRepository;
  authenticatedCandidateId: string;
  displayName: string;
  createdAt: string;
}): Promise<CandidateProfile> {
  assertAuthenticatedId(input.authenticatedCandidateId);
  return input.repository.withCandidateTransaction(input.authenticatedCandidateId, async transaction => {
    const current = await transaction.getProfile();
    if (current) {
      if (current.id !== input.authenticatedCandidateId || current.authUserId !== input.authenticatedCandidateId) {
        throw new Error("Stored profile does not belong to the authenticated user");
      }
      return current;
    }
    const profile = createCandidateProfile({
      id: input.authenticatedCandidateId,
      authUserId: input.authenticatedCandidateId,
      displayName: input.displayName,
      createdAt: input.createdAt
    });
    await transaction.insertProfile(profile);
    return profile;
  });
}

export async function renameCandidateProfile(input: {
  repository: CandidateAccountRepository;
  authenticatedCandidateId: string;
  displayName: string;
  expectedVersion: number;
  updatedAt: string;
}): Promise<CandidateProfile> {
  assertAuthenticatedId(input.authenticatedCandidateId);
  return input.repository.withCandidateTransaction(input.authenticatedCandidateId, async transaction => {
    const current = await transaction.getProfile();
    if (!current || current.id !== input.authenticatedCandidateId
      || current.authUserId !== input.authenticatedCandidateId) {
      throw new Error("Candidate profile was not found for the authenticated user");
    }
    const next = updateCandidateDisplayName(current, {
      displayName: input.displayName,
      expectedVersion: input.expectedVersion,
      updatedAt: input.updatedAt
    });
    await transaction.updateProfile(next, input.expectedVersion);
    return next;
  });
}

export async function startCandidatePreparation(input: {
  repository: CandidateAccountRepository;
  authenticatedCandidateId: string;
  preparation: {
    id: string;
    track: CandidatePreparation["track"];
    createdAt: string;
    targetExamDate?: string;
    weeklyAvailability: CandidatePreparation["weeklyAvailability"];
    weeklyTargetMinutes: number;
    physicalPreparationEnabled?: boolean;
  };
}): Promise<CandidatePreparation> {
  assertAuthenticatedId(input.authenticatedCandidateId);
  return input.repository.withCandidateTransaction(input.authenticatedCandidateId, async transaction => {
    const profile = await transaction.getProfile();
    if (!profile || profile.id !== input.authenticatedCandidateId
      || profile.authUserId !== input.authenticatedCandidateId) {
      throw new Error("Candidate profile is required before starting a preparation");
    }
    const existing = await transaction.listPreparations();
    const preparation = createCandidatePreparation({
      ...input.preparation,
      candidateId: input.authenticatedCandidateId
    }, existing);
    await transaction.insertPreparation(preparation);
    return preparation;
  });
}

export async function updateCandidatePreparationSettings(input: {
  repository: CandidateAccountRepository;
  authenticatedCandidateId: string;
  preparationId: string;
  expectedVersion: number;
  updatedAt: string;
  patch: CandidatePreparationPatch;
}): Promise<CandidatePreparation> {
  assertAuthenticatedId(input.authenticatedCandidateId);
  return input.repository.withCandidateTransaction(input.authenticatedCandidateId, async transaction => {
    const current = (await transaction.listPreparations()).find(item =>
      item.id === input.preparationId && item.candidateId === input.authenticatedCandidateId);
    if (!current) throw new Error("Candidate preparation was not found");
    const next = updateCandidatePreparation(current, {
      expectedVersion: input.expectedVersion,
      updatedAt: input.updatedAt,
      patch: input.patch
    });
    await transaction.updatePreparation(next, input.expectedVersion);
    return next;
  });
}

export async function setCandidatePreparationStatus(input: {
  repository: CandidateAccountRepository;
  authenticatedCandidateId: string;
  preparationId: string;
  expectedVersion: number;
  updatedAt: string;
  status: PreparationStatus;
}): Promise<CandidatePreparation> {
  assertAuthenticatedId(input.authenticatedCandidateId);
  return input.repository.withCandidateTransaction(input.authenticatedCandidateId, async transaction => {
    const preparations = await transaction.listPreparations();
    const current = preparations.find(item =>
      item.id === input.preparationId && item.candidateId === input.authenticatedCandidateId);
    if (!current) throw new Error("Candidate preparation was not found");
    const next = changeCandidatePreparationStatus(current, {
      status: input.status,
      expectedVersion: input.expectedVersion,
      updatedAt: input.updatedAt
    }, preparations.filter(item => item.id !== current.id));
    if (next.version !== current.version) {
      await transaction.updatePreparation(next, input.expectedVersion);
    }
    return next;
  });
}

function assertAuthenticatedId(value: unknown): asserts value is string {
  if (typeof value !== "string" || !value.trim() || value !== value.trim() || value.length > 128) {
    throw new Error("An authenticated candidate ID is required");
  }
}
