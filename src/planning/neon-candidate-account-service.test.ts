import { describe, expect, it } from "vitest";
import { createNeonCandidateAccountService } from "./neon-candidate-account-service";
import type { CandidateAccountRepository, CandidateAccountTransaction } from "./candidate-account-service";
import type { CandidatePreparation, CandidateProfile } from "./candidate-account";
import { createCandidateProfile } from "./candidate-account";

const userId = "10000000-0000-4000-8000-000000000001";
const createdAt = "2026-12-14T10:00:00.000Z";
const slots = [{ weekday: 1, minutes: 60 }, { weekday: 3, minutes: 60 }];

function fixture(authenticatedUserId: string | null = userId) {
  let profile: CandidateProfile | null = null;
  const preparations: CandidatePreparation[] = [];
  const calls = { transactions: 0, inserts: 0 };
  const repository: CandidateAccountRepository = {
    async withCandidateTransaction(candidateId, operation) {
      calls.transactions++;
      if (candidateId !== userId) throw new Error("Candidate scope mismatch");
      const transaction: CandidateAccountTransaction = {
        async getProfile() { return profile; },
        async insertProfile(value) { if (profile) throw new Error("Profile exists"); profile = value; calls.inserts++; },
        async updateProfile() { throw new Error("Not expected"); },
        async listPreparations() { return preparations.map(item => ({ ...item })); },
        async insertPreparation(value) {
          if (preparations.some(item => item.status === "active")) throw new Error("Unique active preparation constraint");
          preparations.push(value); calls.inserts++;
        },
        async updatePreparation() { throw new Error("Not expected"); }
      };
      return operation(transaction);
    }
  };
  const service = createNeonCandidateAccountService({
    authenticator: { async getAuthenticatedUserId() { return authenticatedUserId; } },
    repository
  });
  return { service, calls, getProfile: () => profile, preparations };
}
function body() {
  return {
    displayName: "Alex",
    track: "external-classic",
    targetExamDate: "2027-06-20",
    weeklyAvailability: slots,
    weeklyTargetMinutes: 90,
    physicalPreparationEnabled: false
  };
}

describe("Neon candidate account onboarding service", () => {
  it("requires a validated authenticated session before reading or writing", async () => {
    const db = fixture(null);
    const result = await db.service.completeOnboarding(body());
    expect(result.status).toBe(401);
    expect(db.calls.transactions).toBe(0);
  });
  it("persists profile and preparation together for the authenticated candidate", async () => {
    const db = fixture();
    const result = await db.service.completeOnboarding(body());
    expect(result.status).toBe(201);
    expect(db.getProfile()).toMatchObject({ id: userId, authUserId: userId, displayName: "Alex" });
    expect(db.preparations).toHaveLength(1);
    expect(db.preparations[0]).toMatchObject({ candidateId: userId, track: "external-classic", status: "active" });
    expect(db.calls.inserts).toBe(2);
  });
  it("rejects forged ownership, roles and malformed availability without opening a transaction", async () => {
    const db = fixture();
    const result = await db.service.completeOnboarding({ ...body(), candidateId: "victim", role: "admin" });
    expect(result.status).toBe(400);
    expect(db.calls.transactions).toBe(0);
    const invalid = await db.service.completeOnboarding({ ...body(), weeklyAvailability: [{ weekday: 1, minutes: 10 }] });
    expect(invalid.status).toBe(400);
    expect(db.calls.transactions).toBe(0);
  });
  it("does not create a second active preparation on retry", async () => {
    const db = fixture();
    expect((await db.service.completeOnboarding(body())).status).toBe(201);
    expect((await db.service.completeOnboarding(body())).status).toBe(409);
    expect(db.preparations).toHaveLength(1);
  });
  it("returns only the current candidate's profile and active preparation", async () => {
    const db = fixture();
    await db.service.completeOnboarding(body());
    const result = await db.service.getOnboarding();
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ data: { profile: { id: userId }, activePreparation: { candidateId: userId } } });
  });
});
