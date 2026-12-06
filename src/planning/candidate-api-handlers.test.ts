import { describe, expect, it } from "vitest";
import {
  handleChangeCandidatePreparationStatus,
  handleEnsureCandidateProfile,
  handleGetCandidateWorkspace,
  handleRenameCandidateProfile,
  handleStartCandidatePreparation,
  handleUpdateCandidatePreparation,
  type CandidateApiHandlerDependencies
} from "./candidate-api-handlers";
import type {
  CandidateAccountRepository,
  CandidateAccountTransaction
} from "./candidate-account-service";
import type { CandidatePreparation, CandidateProfile } from "./candidate-account";
import type {
  CandidateWorkspaceReadTransaction,
  CandidateWorkspaceRepository
} from "./candidate-workspace";

const userId = "10000000-0000-4000-8000-000000000001";
const now = "2026-12-06T09:30:00.000Z";
const availability = [{ weekday: 1, minutes: 60 }, { weekday: 3, minutes: 60 }];

function fixture(options: { authenticatedUserId?: string | null; failWrite?: boolean } = {}) {
  let profile: CandidateProfile | null = null;
  let preparations: CandidatePreparation[] = [];
  const calls = { auth: 0, transactions: 0, inserts: 0, updates: 0, workspaceReads: 0 };
  const accountRepository: CandidateAccountRepository = {
    async withCandidateTransaction(authenticatedCandidateId, operation) {
      calls.transactions++;
      if (authenticatedCandidateId !== userId) throw new Error("Scope mismatch");
      const transaction: CandidateAccountTransaction = {
        async getProfile() { return profile; },
        async insertProfile(value) {
          if (options.failWrite) throw new Error("Sensitive database failure detail");
          if (profile) throw new Error("Profile already exists");
          profile = value;
          calls.inserts++;
        },
        async updateProfile(value, expectedVersion) {
          if (options.failWrite) throw new Error("Sensitive database failure detail");
          if (!profile || profile.version !== expectedVersion) throw new Error("Profile version conflict");
          profile = value;
          calls.updates++;
        },
        async listPreparations() { return preparations.map(item => ({ ...item })); },
        async insertPreparation(value) {
          if (options.failWrite) throw new Error("Sensitive database failure detail");
          if (preparations.some(item => item.status === "active")) throw new Error("Unique active preparation constraint");
          preparations = [...preparations, value];
          calls.inserts++;
        },
        async updatePreparation(value, expectedVersion) {
          if (options.failWrite) throw new Error("Sensitive database failure detail");
          const index = preparations.findIndex(item => item.id === value.id);
          if (index < 0 || preparations[index].version !== expectedVersion) throw new Error("Preparation version conflict");
          preparations = preparations.map((item, i) => i === index ? value : item);
          calls.updates++;
        }
      };
      return operation(transaction);
    }
  };

  const workspaceRepository: CandidateWorkspaceRepository = {
    async withCandidateReadScope(authenticatedCandidateId, operation) {
      calls.workspaceReads++;
      if (authenticatedCandidateId !== userId) throw new Error("Read scope mismatch");
      const transaction: CandidateWorkspaceReadTransaction = {
        async getProfile() { return profile; },
        async listPreparations() { return preparations; },
        async getLearningProgress() { return null; },
        async getActiveProgram() { return null; },
        async listRecentMockExams() { return []; }
      };
      return operation(transaction);
    }
  };

  const dependencies: CandidateApiHandlerDependencies = {
    authenticator: {
      async getAuthenticatedUserId() {
        calls.auth++;
        return options.authenticatedUserId === undefined ? userId : options.authenticatedUserId;
      }
    },
    accountRepository,
    workspaceRepository,
    now: () => now,
    createPreparationId: () => "prep-generated-1"
  };
  return {
    dependencies,
    calls,
    getProfile: () => profile,
    getPreparations: () => preparations
  };
}

function preparationBody() {
  return {
    track: "external-classic",
    targetExamDate: "2027-06-20",
    weeklyAvailability: availability,
    weeklyTargetMinutes: 90
  };
}

describe("authenticated candidate API handlers", () => {
  it("authenticates before parsing or touching candidate data", async () => {
    const db = fixture({ authenticatedUserId: null });
    const response = await handleEnsureCandidateProfile({ body: null }, db.dependencies);
    expect(response).toEqual({
      status: 401,
      body: { error: { code: "unauthenticated", message: "Une session utilisateur valide est nécessaire." } }
    });
    expect(db.calls).toMatchObject({ auth: 1, transactions: 0, workspaceReads: 0 });
  });

  it("creates a profile using the authenticated ID and server timestamp only", async () => {
    const db = fixture();
    const response = await handleEnsureCandidateProfile({
      body: { displayName: "Alex" }
    }, db.dependencies);
    expect(response.status).toBe(200);
    expect(db.getProfile()).toMatchObject({
      id: userId, authUserId: userId, displayName: "Alex",
      createdAt: now, updatedAt: now, version: 1
    });
  });

  it("rejects forged profile ownership and role fields without writing", async () => {
    const db = fixture();
    const response = await handleEnsureCandidateProfile({
      body: { displayName: "Alex", authUserId: "victim", role: "admin" }
    }, db.dependencies);
    expect(response.status).toBe(400);
    expect(db.getProfile()).toBeNull();
    expect(db.calls.transactions).toBe(0);
  });

  it("renames a profile and maps stale optimistic versions to a conflict", async () => {
    const db = fixture();
    await handleEnsureCandidateProfile({ body: { displayName: "Alex" } }, db.dependencies);
    const success = await handleRenameCandidateProfile({
      body: { displayName: "Alex P.", expectedVersion: 1 }
    }, db.dependencies);
    expect(success.status).toBe(200);
    expect(db.getProfile()?.version).toBe(2);

    const stale = await handleRenameCandidateProfile({
      body: { displayName: "Other", expectedVersion: 1 }
    }, db.dependencies);
    expect(stale.status).toBe(409);
    expect(db.getProfile()?.displayName).toBe("Alex P.");
  });

  it("starts a preparation with a server-generated ID and creation timestamp", async () => {
    const db = fixture();
    await handleEnsureCandidateProfile({ body: { displayName: "Alex" } }, db.dependencies);
    const response = await handleStartCandidatePreparation({
      body: preparationBody()
    }, db.dependencies);
    expect(response.status).toBe(201);
    expect(db.getPreparations()).toHaveLength(1);
    expect(db.getPreparations()[0]).toMatchObject({
      id: "prep-generated-1", candidateId: userId, track: "external-classic",
      createdAt: now, status: "active"
    });
  });

  it("rejects candidate-supplied preparation IDs, owner IDs and lifecycle fields", async () => {
    const db = fixture();
    await handleEnsureCandidateProfile({ body: { displayName: "Alex" } }, db.dependencies);
    const response = await handleStartCandidatePreparation({
      body: { ...preparationBody(), id: "chosen", candidateId: "victim", status: "archived" }
    }, db.dependencies);
    expect(response.status).toBe(400);
    expect(db.getPreparations()).toHaveLength(0);
  });

  it("updates only allowlisted preparation settings and then pauses it", async () => {
    const db = fixture();
    await handleEnsureCandidateProfile({ body: { displayName: "Alex" } }, db.dependencies);
    await handleStartCandidatePreparation({ body: preparationBody() }, db.dependencies);

    const updated = await handleUpdateCandidatePreparation({
      preparationId: "prep-generated-1",
      body: { expectedVersion: 1, patch: { weeklyTargetMinutes: 75, physicalPreparationEnabled: true } }
    }, db.dependencies);
    expect(updated.status).toBe(200);
    expect(db.getPreparations()[0]).toMatchObject({
      weeklyTargetMinutes: 75, physicalPreparationEnabled: true, version: 2
    });

    const paused = await handleChangeCandidatePreparationStatus({
      preparationId: "prep-generated-1",
      body: { expectedVersion: 2, status: "paused" }
    }, db.dependencies);
    expect(paused.status).toBe(200);
    expect(db.getPreparations()[0]).toMatchObject({ status: "paused", version: 3 });
  });

  it("rejects a preparation update that attempts to change the track", async () => {
    const db = fixture();
    await handleEnsureCandidateProfile({ body: { displayName: "Alex" } }, db.dependencies);
    await handleStartCandidatePreparation({ body: preparationBody() }, db.dependencies);
    const response = await handleUpdateCandidatePreparation({
      preparationId: "prep-generated-1",
      body: { expectedVersion: 1, patch: { track: "external-spv" } }
    }, db.dependencies);
    expect(response.status).toBe(400);
    expect(db.getPreparations()[0].track).toBe("external-classic");
  });

  it("maps cross-field preparation validation to a client error without mutation", async () => {
    const db = fixture();
    await handleEnsureCandidateProfile({ body: { displayName: "Alex" } }, db.dependencies);
    await handleStartCandidatePreparation({ body: preparationBody() }, db.dependencies);
    const response = await handleUpdateCandidatePreparation({
      preparationId: "prep-generated-1",
      body: { expectedVersion: 1, patch: { weeklyTargetMinutes: 150 } }
    }, db.dependencies);
    expect(response.status).toBe(400);
    expect(db.getPreparations()[0]).toMatchObject({ weeklyTargetMinutes: 90, version: 1 });
  });

  it("maps a missing prerequisite profile to a state conflict", async () => {
    const db = fixture();
    const response = await handleStartCandidatePreparation({
      body: preparationBody()
    }, db.dependencies);
    expect(response.status).toBe(409);
    expect(db.getPreparations()).toHaveLength(0);
  });

  it("returns only the authenticated candidate workspace and bounds query options", async () => {
    const db = fixture();
    await handleEnsureCandidateProfile({ body: { displayName: "Alex" } }, db.dependencies);
    const response = await handleGetCandidateWorkspace({
      query: { recentExamLimit: "5" }
    }, db.dependencies);
    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty("data");
    expect(db.calls.workspaceReads).toBe(1);

    const invalid = await handleGetCandidateWorkspace({
      query: { recentExamLimit: "1000" }
    }, db.dependencies);
    expect(invalid.status).toBe(400);
    expect(db.calls.workspaceReads).toBe(1);
  });

  it("returns a generic server error without leaking database messages", async () => {
    const db = fixture({ failWrite: true });
    const response = await handleEnsureCandidateProfile({
      body: { displayName: "Alex" }
    }, db.dependencies);
    expect(response).toEqual({
      status: 500,
      body: { error: { code: "internal_error", message: "Une erreur interne est survenue. Réessayez ultérieurement." } }
    });
    expect(JSON.stringify(response)).not.toContain("Sensitive database failure detail");
  });

  it("does not accept an invalid authenticated identity from the authenticator", async () => {
    const db = fixture({ authenticatedUserId: " victim " });
    const response = await handleEnsureCandidateProfile({
      body: { displayName: "Alex" }
    }, db.dependencies);
    expect(response.status).toBe(401);
    expect(db.calls.transactions).toBe(0);
  });
});
