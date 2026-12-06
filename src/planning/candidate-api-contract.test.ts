import { describe, expect, it } from "vitest";
import {
  CandidateApiValidationError,
  parseCandidateWorkspaceQuery,
  parseEnsureCandidateProfileBody,
  parseChangeCandidatePreparationStatusBody,
  parsePreparationId,
  parseRenameCandidateProfileBody,
  parseStartCandidatePreparationBody,
  parseUpdateCandidatePreparationBody
} from "./candidate-api-contract";

const availability = [
  { weekday: 1, minutes: 60 },
  { weekday: 3, minutes: 90 }
];

describe("candidate API request contracts", () => {
  it("accepts profile onboarding with only a display name", () => {
    expect(parseEnsureCandidateProfileBody({ displayName: "  Alex  " })).toEqual({ displayName: "Alex" });
    expect(() => parseEnsureCandidateProfileBody({
      displayName: "Alex", authUserId: "victim"
    })).toThrow(/unsupported field/);
  });

  it("accepts a minimal profile rename and trims display name", () => {
    expect(parseRenameCandidateProfileBody({
      displayName: "  Alex  ", expectedVersion: 2
    })).toEqual({ displayName: "Alex", expectedVersion: 2 });
  });

  it.each([
    null, [], "hello", 42, {}
  ])("rejects malformed profile bodies: %s", value => {
    expect(() => parseRenameCandidateProfileBody(value)).toThrow(CandidateApiValidationError);
  });

  it("rejects profile fields that must be derived by the server", () => {
    expect(() => parseRenameCandidateProfileBody({
      displayName: "Alex", expectedVersion: 1, authUserId: "victim"
    })).toThrow(/unsupported field/);
    expect(() => parseRenameCandidateProfileBody({
      displayName: "Alex", expectedVersion: 1, role: "admin"
    })).toThrow(/unsupported field/);
  });

  it("rejects blank names, oversized names and invalid versions", () => {
    for (const displayName of [" ", "x".repeat(81)]) {
      expect(() => parseRenameCandidateProfileBody({ displayName, expectedVersion: 1 })).toThrow();
    }
    for (const expectedVersion of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, "1"]) {
      expect(() => parseRenameCandidateProfileBody({ displayName: "Alex", expectedVersion })).toThrow();
    }
  });

  it("accepts valid preparation creation input and applies safe defaults", () => {
    expect(parseStartCandidatePreparationBody({
      track: "external-classic",
      weeklyAvailability: availability,
      weeklyTargetMinutes: 120
    })).toEqual({
      track: "external-classic",
      weeklyAvailability: availability,
      weeklyTargetMinutes: 120,
      physicalPreparationEnabled: false
    });
  });

  it("accepts the SPV pathway and an optional target date", () => {
    expect(parseStartCandidatePreparationBody({
      track: "external-spv",
      targetExamDate: "2027-06-20",
      weeklyAvailability: availability,
      weeklyTargetMinutes: 120,
      physicalPreparationEnabled: true
    })).toMatchObject({
      track: "external-spv", targetExamDate: "2027-06-20", physicalPreparationEnabled: true
    });
  });

  it("rejects candidate-controlled IDs, status, timestamps and role fields on creation", () => {
    for (const extra of [
      { id: "chosen-id" },
      { candidateId: "victim" },
      { createdAt: "2026-12-06T00:00:00.000Z" },
      { status: "active" },
      { role: "admin" }
    ]) {
      expect(() => parseStartCandidatePreparationBody({
        track: "external-classic", weeklyAvailability: availability,
        weeklyTargetMinutes: 120, ...extra
      })).toThrow(/unsupported field/);
    }
  });

  it("rejects invalid tracks, invalid dates and impossible weekly targets", () => {
    const base = {
      track: "external-classic",
      weeklyAvailability: availability,
      weeklyTargetMinutes: 120
    };
    expect(() => parseStartCandidatePreparationBody({ ...base, track: "internal" })).toThrow(/track/);
    expect(() => parseStartCandidatePreparationBody({ ...base, targetExamDate: "2027-02-30" })).toThrow(/real calendar date/);
    expect(() => parseStartCandidatePreparationBody({ ...base, weeklyTargetMinutes: 151 })).toThrow(/total weekly availability/);
    expect(() => parseStartCandidatePreparationBody({ ...base, weeklyTargetMinutes: 19 })).toThrow(/total weekly availability/);
  });

  it("validates availability slots and sorts them by weekday", () => {
    const parsed = parseStartCandidatePreparationBody({
      track: "external-classic",
      weeklyAvailability: [...availability].reverse(),
      weeklyTargetMinutes: 120
    });
    expect(parsed.weeklyAvailability.map(slot => slot.weekday)).toEqual([1, 3]);

    for (const slots of [
      [],
      Array.from({ length: 8 }, (_, weekday) => ({ weekday: weekday % 7, minutes: 30 })),
      [{ weekday: 1, minutes: 30 }, { weekday: 1, minutes: 60 }],
      [{ weekday: 7, minutes: 30 }],
      [{ weekday: 1, minutes: 19 }],
      [{ weekday: 1, minutes: 601 }],
      [{ weekday: 1, minutes: 30, secret: true }]
    ]) {
      expect(() => parseStartCandidatePreparationBody({
        track: "external-classic", weeklyAvailability: slots, weeklyTargetMinutes: 30
      })).toThrow();
    }
  });

  it("rejects non-boolean physical preparation flags", () => {
    expect(() => parseStartCandidatePreparationBody({
      track: "external-classic", weeklyAvailability: availability,
      weeklyTargetMinutes: 120, physicalPreparationEnabled: "true"
    })).toThrow(/must be boolean/);
  });

  it("accepts only explicitly editable preparation fields", () => {
    expect(parseUpdateCandidatePreparationBody({
      expectedVersion: 3,
      patch: { weeklyTargetMinutes: 90, physicalPreparationEnabled: true }
    })).toEqual({
      expectedVersion: 3,
      patch: { weeklyTargetMinutes: 90, physicalPreparationEnabled: true }
    });
  });

  it("rejects attempts to edit pathway, ownership, lifecycle and version", () => {
    for (const forbidden of [
      { track: "external-spv" },
      { candidateId: "victim" },
      { id: "other" },
      { status: "archived" },
      { version: 99 },
      { createdAt: "2026-12-06T00:00:00.000Z" }
    ]) {
      expect(() => parseUpdateCandidatePreparationBody({
        expectedVersion: 1, patch: { weeklyTargetMinutes: 90, ...forbidden }
      })).toThrow(/unsupported field/);
    }
  });

  it("rejects empty patches, invalid dates and malformed availability patches", () => {
    expect(() => parseUpdateCandidatePreparationBody({ expectedVersion: 1, patch: {} })).toThrow(/at least one/);
    expect(() => parseUpdateCandidatePreparationBody({
      expectedVersion: 1, patch: { targetExamDate: "2027-13-01" }
    })).toThrow(/real calendar date/);
    expect(() => parseUpdateCandidatePreparationBody({
      expectedVersion: 1, patch: { weeklyAvailability: [{ weekday: 1, minutes: 600 }, { weekday: 1, minutes: 600 }] }
    })).toThrow(/duplicate weekdays/);
    expect(() => parseUpdateCandidatePreparationBody({
      expectedVersion: 1, patch: { physicalPreparationEnabled: 1 }
    })).toThrow(/must be boolean/);
  });

  it("requires a valid expected version and rejects unsupported patch fields", () => {
    expect(() => parseUpdateCandidatePreparationBody({
      expectedVersion: 0, patch: { weeklyTargetMinutes: 90 }
    })).toThrow(/positive safe integer/);
    expect(() => parseUpdateCandidatePreparationBody({
      expectedVersion: 1, patch: { targetExamDate: null }
    })).toThrow(/YYYY-MM-DD/);
    expect(() => parseUpdateCandidatePreparationBody({
      expectedVersion: 1, patch: { adminComment: "override" }
    })).toThrow(/unsupported field/);
  });

  it("accepts lifecycle changes with optimistic versions", () => {
    expect(parseChangeCandidatePreparationStatusBody({
      expectedVersion: 4, status: "paused"
    })).toEqual({ expectedVersion: 4, status: "paused" });
    expect(parseChangeCandidatePreparationStatusBody({
      expectedVersion: 4, status: "active"
    })).toEqual({ expectedVersion: 4, status: "active" });
  });

  it("rejects unsupported lifecycle states and client role changes", () => {
    expect(() => parseChangeCandidatePreparationStatusBody({
      expectedVersion: 1, status: "deleted"
    })).toThrow(/status/);
    expect(() => parseChangeCandidatePreparationStatusBody({
      expectedVersion: 1, status: "paused", role: "admin"
    })).toThrow(/unsupported field/);
  });

  it("parses a bounded workspace query and supplies a default", () => {
    expect(parseCandidateWorkspaceQuery({})).toEqual({ recentExamLimit: 5 });
    expect(parseCandidateWorkspaceQuery({ recentExamLimit: "1" })).toEqual({ recentExamLimit: 1 });
    expect(parseCandidateWorkspaceQuery({ recentExamLimit: "20" })).toEqual({ recentExamLimit: 20 });
  });

  it("rejects arrays, noncanonical numbers and excessive workspace limits", () => {
    for (const query of [
      null, [], { recentExamLimit: "0" }, { recentExamLimit: "21" },
      { recentExamLimit: "01" }, { recentExamLimit: "1.5" },
      { recentExamLimit: 5 }, { recentExamLimit: ["5"] },
      { recentExamLimit: "5", userId: "victim" }
    ]) {
      expect(() => parseCandidateWorkspaceQuery(query)).toThrow();
    }
  });

  it("validates path IDs without accepting whitespace or oversized values", () => {
    expect(parsePreparationId("prep-123")).toBe("prep-123");
    for (const id of ["", " prep-123", "prep-123 ", "x".repeat(129), null, 123]) {
      expect(() => parsePreparationId(id)).toThrow(/preparationId/);
    }
  });

  it("rejects object properties inherited from a custom prototype", () => {
    const body = Object.create({ role: "admin" }) as Record<string, unknown>;
    body.displayName = "Alex";
    body.expectedVersion = 1;
    // JSON parsers create own enumerable properties; inherited properties are ignored,
    // but no authorization decision is ever based on this body.
    expect(parseRenameCandidateProfileBody(body)).toEqual({
      displayName: "Alex", expectedVersion: 1
    });
  });
});
