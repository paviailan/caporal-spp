import { describe, expect, it } from "vitest";
import {
  ensureCandidateProfile,
  renameCandidateProfile,
  setCandidatePreparationStatus,
  startCandidatePreparation,
  updateCandidatePreparationSettings,
  type CandidateAccountRepository,
  type CandidateAccountTransaction
} from "./candidate-account-service";
import { createCandidateProfile, type CandidatePreparation, type CandidateProfile } from "./candidate-account";

const candidateId = "candidate-1";
const createdAt = "2026-12-05T12:00:00.000Z";
const updatedAt = "2026-12-06T12:00:00.000Z";
const profile = createCandidateProfile({
  id: candidateId, authUserId: candidateId, displayName: "Alex", createdAt
});
const availability = [{ weekday: 1, minutes: 60 }, { weekday: 3, minutes: 60 }];

function repositoryFixture(input: {
  profile?: CandidateProfile | null;
  preparations?: CandidatePreparation[];
  rejectDuplicateActive?: boolean;
} = {}) {
  let storedProfile = input.profile === undefined ? profile : input.profile;
  const preparations = [...(input.preparations ?? [])];
  const calls = { transactions: 0, insertsProfile: 0, updatesProfile: 0, insertsPreparation: 0, updatesPreparation: 0 };
  const transaction: CandidateAccountTransaction = {
    async getProfile() { return storedProfile; },
    async insertProfile(value) {
      if (storedProfile) throw new Error("Profile already exists");
      storedProfile = { ...value };
      calls.insertsProfile++;
    },
    async updateProfile(value, expectedVersion) {
      if (!storedProfile || storedProfile.version !== expectedVersion) throw new Error("Profile version conflict");
      storedProfile = { ...value };
      calls.updatesProfile++;
    },
    async listPreparations() { return preparations.map(item => ({ ...item, weeklyAvailability: item.weeklyAvailability.map(slot => ({ ...slot })) })); },
    async insertPreparation(value) {
      if (preparations.some(item => item.id === value.id)) throw new Error("Duplicate preparation ID");
      if (input.rejectDuplicateActive && value.status === "active"
        && preparations.some(item => item.candidateId === value.candidateId && item.status === "active")) {
        throw new Error("Unique active preparation constraint");
      }
      preparations.push({ ...value });
      calls.insertsPreparation++;
    },
    async updatePreparation(value, expectedVersion) {
      const index = preparations.findIndex(item => item.id === value.id && item.candidateId === value.candidateId);
      if (index < 0 || preparations[index].version !== expectedVersion) throw new Error("Preparation version conflict");
      preparations[index] = { ...value };
      calls.updatesPreparation++;
    }
  };
  const repository: CandidateAccountRepository = {
    async withCandidateTransaction(authenticatedId, operation) {
      calls.transactions++;
      if (authenticatedId !== candidateId) throw new Error("Candidate transaction scope denied");
      return operation(transaction);
    }
  };
  return {
    repository, calls,
    get profile() { return storedProfile; },
    preparations
  };
}

function preparationInput(id = "prep-1") {
  return {
    id, track: "external-classic" as const, createdAt, targetExamDate: "2027-06-20",
    weeklyAvailability: availability, weeklyTargetMinutes: 90
  };
}

describe("candidate account transactional services", () => {
  it("creates a profile once and returns the existing authenticated profile on retry", async () => {
    const store = repositoryFixture({ profile: null });
    const first = await ensureCandidateProfile({
      repository: store.repository, authenticatedCandidateId: candidateId, displayName: "Alex", createdAt
    });
    const retry = await ensureCandidateProfile({
      repository: store.repository, authenticatedCandidateId: candidateId, displayName: "Ignored", createdAt
    });
    expect(first).toEqual(retry);
    expect(store.calls.insertsProfile).toBe(1);
    expect(store.profile?.displayName).toBe("Alex");
  });

  it("rejects an invalid authenticated identity before opening a transaction", async () => {
    const store = repositoryFixture({ profile: null });
    await expect(ensureCandidateProfile({
      repository: store.repository, authenticatedCandidateId: " ", displayName: "Alex", createdAt
    })).rejects.toThrow(/authenticated candidate ID/);
    expect(store.calls.transactions).toBe(0);
  });

  it("refuses a stored profile owned by a different Auth identity", async () => {
    const foreign = createCandidateProfile({
      id: "other", authUserId: "other", displayName: "Other", createdAt
    });
    const store = repositoryFixture({ profile: foreign });
    await expect(ensureCandidateProfile({
      repository: store.repository, authenticatedCandidateId: candidateId, displayName: "Alex", createdAt
    })).rejects.toThrow(/does not belong/);
  });

  it("renames the authenticated candidate profile using optimistic versioning", async () => {
    const store = repositoryFixture();
    const updated = await renameCandidateProfile({
      repository: store.repository, authenticatedCandidateId: candidateId,
      displayName: "Alex P.", expectedVersion: 1, updatedAt
    });
    expect(updated.displayName).toBe("Alex P.");
    expect(updated.version).toBe(2);
    expect(store.calls.updatesProfile).toBe(1);
    await expect(renameCandidateProfile({
      repository: store.repository, authenticatedCandidateId: candidateId,
      displayName: "Other", expectedVersion: 1, updatedAt
    })).rejects.toThrow(/Stale/);
  });

  it("starts a preparation for the authenticated candidate and keeps pathways separate", async () => {
    const store = repositoryFixture();
    const created = await startCandidatePreparation({
      repository: store.repository, authenticatedCandidateId: candidateId, preparation: preparationInput()
    });
    expect(created.candidateId).toBe(candidateId);
    expect(created.status).toBe("active");
    expect(store.calls.insertsPreparation).toBe(1);
  });

  it("rejects starting a second active preparation before persistence", async () => {
    const store = repositoryFixture({
      preparations: [{
        id: "existing", candidateId, track: "external-classic", status: "active",
        createdAt, updatedAt: createdAt, version: 1,
        weeklyAvailability: availability, weeklyTargetMinutes: 90, physicalPreparationEnabled: false
      }]
    });
    await expect(startCandidatePreparation({
      repository: store.repository, authenticatedCandidateId: candidateId,
      preparation: preparationInput("prep-2")
    })).rejects.toThrow(/already has an active/);
    expect(store.calls.insertsPreparation).toBe(0);
  });

  it("updates settings only on a preparation owned by the authenticated candidate", async () => {
    const existing: CandidatePreparation = {
      id: "prep-1", candidateId, track: "external-classic", status: "active",
      createdAt, updatedAt: createdAt, version: 1,
      weeklyAvailability: availability, weeklyTargetMinutes: 90, physicalPreparationEnabled: false
    };
    const store = repositoryFixture({ preparations: [existing] });
    const updated = await updateCandidatePreparationSettings({
      repository: store.repository, authenticatedCandidateId: candidateId,
      preparationId: "prep-1", expectedVersion: 1, updatedAt,
      patch: { weeklyTargetMinutes: 75, physicalPreparationEnabled: true }
    });
    expect(updated.weeklyTargetMinutes).toBe(75);
    expect(updated.version).toBe(2);
    expect(store.calls.updatesPreparation).toBe(1);
    await expect(updateCandidatePreparationSettings({
      repository: store.repository, authenticatedCandidateId: candidateId,
      preparationId: "unknown", expectedVersion: 1, updatedAt,
      patch: { weeklyTargetMinutes: 75 }
    })).rejects.toThrow(/not found/);
  });

  it("pauses and archives a preparation while preserving optimistic versions", async () => {
    const existing: CandidatePreparation = {
      id: "prep-1", candidateId, track: "external-classic", status: "active",
      createdAt, updatedAt: createdAt, version: 1,
      weeklyAvailability: availability, weeklyTargetMinutes: 90, physicalPreparationEnabled: false
    };
    const store = repositoryFixture({ preparations: [existing] });
    const paused = await setCandidatePreparationStatus({
      repository: store.repository, authenticatedCandidateId: candidateId,
      preparationId: "prep-1", expectedVersion: 1, updatedAt, status: "paused"
    });
    expect(paused.status).toBe("paused");
    expect(paused.version).toBe(2);
    const archived = await setCandidatePreparationStatus({
      repository: store.repository, authenticatedCandidateId: candidateId,
      preparationId: "prep-1", expectedVersion: 2,
      updatedAt: "2026-12-07T12:00:00.000Z", status: "archived"
    });
    expect(archived.status).toBe("archived");
    expect(archived.version).toBe(3);
  });

  it("uses the database uniqueness constraint as a final concurrent-write guard", async () => {
    const existing: CandidatePreparation = {
      id: "prep-1", candidateId, track: "external-classic", status: "active",
      createdAt, updatedAt: createdAt, version: 1,
      weeklyAvailability: availability, weeklyTargetMinutes: 90, physicalPreparationEnabled: false
    };
    const store = repositoryFixture({ preparations: [existing], rejectDuplicateActive: true });
    await expect(startCandidatePreparation({
      repository: store.repository, authenticatedCandidateId: candidateId,
      preparation: preparationInput("prep-2")
    })).rejects.toThrow(/already has an active/);
    expect(store.preparations).toHaveLength(1);
  });
});
