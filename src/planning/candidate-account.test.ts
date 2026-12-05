import { describe, expect, it } from "vitest";
import {
  changeCandidatePreparationStatus,
  createCandidatePreparation,
  createCandidateProfile,
  updateCandidateDisplayName,
  updateCandidatePreparation,
  type CandidatePreparation
} from "./candidate-account";

const createdAt = "2026-12-05T12:00:00.000Z";
const updatedAt = "2026-12-06T12:00:00.000Z";
const availability = [{ weekday: 1, minutes: 60 }, { weekday: 3, minutes: 45 }, { weekday: 6, minutes: 90 }];

function preparation(overrides: Partial<Parameters<typeof createCandidatePreparation>[0]> = {}) {
  return createCandidatePreparation({
    id: "prep-1",
    candidateId: "candidate-1",
    track: "external-classic",
    createdAt,
    targetExamDate: "2027-06-20",
    weeklyAvailability: availability,
    weeklyTargetMinutes: 150,
    ...overrides
  });
}

describe("candidate profile and preparation domain", () => {
  it("creates a minimal candidate profile without collecting unnecessary personal data", () => {
    const profile = createCandidateProfile({
      id: "profile-1", authUserId: "auth-user-1", displayName: "  Alex  ", createdAt
    });
    expect(profile).toEqual({
      id: "profile-1", authUserId: "auth-user-1", displayName: "Alex",
      createdAt, updatedAt: createdAt, version: 1
    });
  });

  it("rejects malformed profile IDs, names and timestamps", () => {
    expect(() => createCandidateProfile({
      id: " ", authUserId: "auth-1", displayName: "Alex", createdAt
    })).toThrow(/profile ID/);
    expect(() => createCandidateProfile({
      id: "p1", authUserId: " ", displayName: "Alex", createdAt
    })).toThrow(/auth user ID/);
    expect(() => createCandidateProfile({
      id: "p1", authUserId: "auth-1", displayName: "  ", createdAt
    })).toThrow(/Display name/);
    expect(() => createCandidateProfile({
      id: "p1", authUserId: "auth-1", displayName: "Alex", createdAt: "2026-02-30T12:00:00.000Z"
    })).toThrow(/canonical ISO/);
  });

  it("updates display name only when the expected version matches", () => {
    const profile = createCandidateProfile({
      id: "profile-1", authUserId: "auth-user-1", displayName: "Alex", createdAt
    });
    const updated = updateCandidateDisplayName(profile, {
      displayName: "  Alex P. ", expectedVersion: 1, updatedAt
    });
    expect(updated.displayName).toBe("Alex P.");
    expect(updated.version).toBe(2);
    expect(profile.displayName).toBe("Alex");
    expect(() => updateCandidateDisplayName(profile, {
      displayName: "Other", expectedVersion: 2, updatedAt
    })).toThrow(/Stale/);
  });

  it("creates a classic preparation with a normalized availability copy", () => {
    const sourceAvailability = [...availability].reverse();
    const result = preparation({ weeklyAvailability: sourceAvailability });
    expect(result.status).toBe("active");
    expect(result.track).toBe("external-classic");
    expect(result.weeklyAvailability.map(slot => slot.weekday)).toEqual([1, 3, 6]);
    expect(sourceAvailability.map(slot => slot.weekday)).toEqual([6, 3, 1]);
    expect(result.physicalPreparationEnabled).toBe(false);
  });

  it("supports the separate SPV pathway and optional physical preparation", () => {
    const result = preparation({
      id: "prep-spv", track: "external-spv", physicalPreparationEnabled: true
    });
    expect(result.track).toBe("external-spv");
    expect(result.physicalPreparationEnabled).toBe(true);
  });

  it("allows only one active preparation per candidate", () => {
    const first = preparation();
    expect(() => preparation({ id: "prep-2" })).toThrow(/already has an active/);
    const paused = changeCandidatePreparationStatus(first, {
      status: "paused", expectedVersion: 1, updatedAt
    });
    expect(preparation({ id: "prep-2" , createdAt: updatedAt, targetExamDate: "2027-06-20" })).toMatchObject({ status: "active" });
    expect(paused.status).toBe("paused");
  });

  it("rejects corrupted or duplicate IDs in the existing preparation aggregate", () => {
    const current = preparation();
    expect(() => createCandidatePreparation({
      id: "new-prep", candidateId: "candidate-1", track: "external-spv", createdAt: updatedAt,
      weeklyAvailability: availability, weeklyTargetMinutes: 150
    }, [current, { ...current, id: "duplicate-id" }])).not.toThrow();
    expect(() => createCandidatePreparation({
      id: "new-prep", candidateId: "candidate-1", track: "external-spv", createdAt: updatedAt,
      weeklyAvailability: availability, weeklyTargetMinutes: 150
    }, [current, { ...current, id: current.id }])).toThrow(/IDs must be unique/);
    expect(() => createCandidatePreparation({
      id: "new-prep", candidateId: "candidate-1", track: "external-spv", createdAt: updatedAt,
      weeklyAvailability: availability, weeklyTargetMinutes: 150
    }, [{ ...current, status: "unknown" as never }])).toThrow(/unsupported status/);
  });

  it("rejects preparations belonging to another candidate in the same aggregate", () => {
    const other = preparation({ id: "other", candidateId: "candidate-2" });
    expect(() => preparation({ id: "prep-2", candidateId: "candidate-1", createdAt: updatedAt, targetExamDate: "2027-06-20" }))
      .toThrow(/already has an active/);
    expect(() => createCandidatePreparation({
      id: "prep-3", candidateId: "candidate-1", track: "external-spv", createdAt: updatedAt,
      weeklyAvailability: availability, weeklyTargetMinutes: 150
    }, [other])).toThrow(/different candidates/);
  });

  it("rejects duplicate IDs, invalid tracks, invalid target dates and bad availability", () => {
    expect(() => preparation({ track: "internal" as never })).toThrow(/Unsupported exam track/);
    expect(() => preparation({ targetExamDate: "2026-12-05" })).toThrow(/after preparation creation/);
    expect(() => preparation({ targetExamDate: "2027-02-30" })).toThrow(/real calendar date/);
    expect(() => preparation({ weeklyAvailability: [{ weekday: 1, minutes: 60 }, { weekday: 1, minutes: 30 }] }))
      .toThrow(/unique weekdays/);
    expect(() => preparation({ weeklyAvailability: [{ weekday: 7, minutes: 60 }] })).toThrow(/unique weekdays/);
    expect(() => preparation({ weeklyTargetMinutes: 200 })).toThrow(/total declared availability/);
    expect(() => preparation({ weeklyTargetMinutes: 0 })).toThrow(/total declared availability/);
    expect(() => createCandidatePreparation({
      id: "prep-1", candidateId: "candidate-1", track: "external-classic", createdAt,
      weeklyAvailability: availability, weeklyTargetMinutes: 150
    }, [preparation()])).toThrow(/ID already exists/);
  });

  it("updates only permitted preparation fields with optimistic versioning", () => {
    const current = preparation();
    const updated = updateCandidatePreparation(current, {
      expectedVersion: 1,
      updatedAt,
      patch: { weeklyTargetMinutes: 120, physicalPreparationEnabled: true }
    });
    expect(updated.weeklyTargetMinutes).toBe(120);
    expect(updated.physicalPreparationEnabled).toBe(true);
    expect(updated.version).toBe(2);
    expect(current.weeklyTargetMinutes).toBe(150);
    expect(() => updateCandidatePreparation(current, {
      expectedVersion: 2, updatedAt, patch: { weeklyTargetMinutes: 120 }
    })).toThrow(/Stale/);
  });

  it("does not allow changing the preparation pathway through a generic patch", () => {
    const current = preparation();
    expect(() => updateCandidatePreparation(current, {
      expectedVersion: 1, updatedAt,
      patch: { track: "external-spv" } as never
    })).toThrow(/unsupported field/);
  });

  it("does not allow reducing availability below the weekly target", () => {
    const current = preparation();
    expect(() => updateCandidatePreparation(current, {
      expectedVersion: 1, updatedAt,
      patch: { weeklyAvailability: [{ weekday: 1, minutes: 60 }] }
    })).toThrow(/total declared availability/);
  });

  it("enforces valid lifecycle transitions and one active preparation", () => {
    const current = preparation();
    const paused = changeCandidatePreparationStatus(current, {
      status: "paused", expectedVersion: 1, updatedAt
    });
    const resumed = changeCandidatePreparationStatus(paused, {
      status: "active", expectedVersion: 2, updatedAt: "2026-12-07T12:00:00.000Z"
    });
    expect(resumed.status).toBe("active");
    expect(resumed.version).toBe(3);
    const activeOther = preparation({ id: "other", candidateId: "candidate-1", createdAt: updatedAt });
    expect(() => changeCandidatePreparationStatus(paused, {
      status: "active", expectedVersion: 2, updatedAt: "2026-12-07T12:00:00.000Z"
    }, [activeOther])).toThrow(/already has an active/);
  });

  it("makes archived preparations terminal", () => {
    const current = preparation();
    const archived = changeCandidatePreparationStatus(current, {
      status: "archived", expectedVersion: 1, updatedAt
    });
    expect(archived.status).toBe("archived");
    expect(() => changeCandidatePreparationStatus(archived, {
      status: "active", expectedVersion: 2, updatedAt: "2026-12-07T12:00:00.000Z"
    })).toThrow(/cannot be reactivated/);
  });

  it("keeps an identical status update idempotent", () => {
    const current = preparation();
    const same = changeCandidatePreparationStatus(current, {
      status: "active", expectedVersion: 1, updatedAt
    });
    expect(same).toEqual(current);
    expect(same).not.toBe(current);
  });

  it("rejects timestamps moving backwards and malformed patches", () => {
    const current = preparation();
    expect(() => updateCandidatePreparation(current, {
      expectedVersion: 1, updatedAt: "2026-12-04T12:00:00.000Z",
      patch: { weeklyTargetMinutes: 120 }
    })).toThrow(/move backwards/);
    expect(() => updateCandidatePreparation(current, {
      expectedVersion: 1, updatedAt, patch: null as never
    })).toThrow(/must be an object/);
  });
});
