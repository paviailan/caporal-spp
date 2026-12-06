import type { ExamTrack } from "./types";
import type { WeeklyAvailability } from "./program";

export type PreparationStatus = "active" | "paused" | "archived";

export interface CandidateProfile {
  id: string;
  authUserId: string;
  displayName: string;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface CandidatePreparation {
  id: string;
  candidateId: string;
  track: ExamTrack;
  status: PreparationStatus;
  createdAt: string;
  updatedAt: string;
  version: number;
  targetExamDate?: string;
  weeklyAvailability: WeeklyAvailability[];
  weeklyTargetMinutes: number;
  physicalPreparationEnabled: boolean;
}

export interface CreateCandidatePreparationInput {
  id: string;
  candidateId: string;
  track: ExamTrack;
  createdAt: string;
  targetExamDate?: string;
  weeklyAvailability: WeeklyAvailability[];
  weeklyTargetMinutes: number;
  physicalPreparationEnabled?: boolean;
}

export type CandidatePreparationPatch = Partial<Pick<
  CandidatePreparation,
  "targetExamDate" | "weeklyAvailability" | "weeklyTargetMinutes" | "physicalPreparationEnabled"
>>;

function assertId(value: unknown, field: string): asserts value is string {
  if (typeof value !== "string" || !value.trim() || value !== value.trim() || value.length > 128) {
    throw new Error(`${field} must be a non-empty trimmed ID (max 128 characters)`);
  }
}

function assertTimestamp(value: string, field: string): void {
  if (typeof value !== "string") throw new Error(`${field} must be an ISO timestamp`);
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== value) {
    throw new Error(`${field} must be a canonical ISO timestamp`);
  }
}

function assertDate(value: string, field: string): void {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${field} must use YYYY-MM-DD`);
  }
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new Error(`${field} must be a real calendar date`);
  }
}

function cloneAvailability(slots: WeeklyAvailability[]): WeeklyAvailability[] {
  if (!Array.isArray(slots) || slots.length === 0) {
    throw new Error("At least one weekly availability slot is required");
  }
  const seen = new Set<number>();
  const result = slots.map(slot => {
    if (!slot || typeof slot !== "object"
      || !Number.isInteger(slot.weekday) || slot.weekday < 0 || slot.weekday > 6
      || !Number.isInteger(slot.minutes) || slot.minutes < 20 || slot.minutes > 600
      || seen.has(slot.weekday)) {
      throw new Error("Weekly availability must have unique weekdays and 20–600 minutes per day");
    }
    seen.add(slot.weekday);
    return { weekday: slot.weekday, minutes: slot.minutes };
  });
  return result.sort((a, b) => a.weekday - b.weekday);
}

function validatePreparationValues(input: {
  track: ExamTrack;
  createdAt: string;
  targetExamDate?: string;
  weeklyAvailability: WeeklyAvailability[];
  weeklyTargetMinutes: number;
  physicalPreparationEnabled: boolean;
}): WeeklyAvailability[] {
  if (input.track !== "external-classic" && input.track !== "external-spv") {
    throw new Error("Unsupported exam track");
  }
  assertTimestamp(input.createdAt, "createdAt");
  const availability = cloneAvailability(input.weeklyAvailability);
  const availableMinutes = availability.reduce((sum, slot) => sum + slot.minutes, 0);
  if (!Number.isInteger(input.weeklyTargetMinutes) || input.weeklyTargetMinutes < 20
    || input.weeklyTargetMinutes > availableMinutes) {
    throw new Error("Weekly target must be between 20 minutes and total declared availability");
  }
  if (input.targetExamDate !== undefined) {
    assertDate(input.targetExamDate, "targetExamDate");
    if (input.targetExamDate <= input.createdAt.slice(0, 10)) {
      throw new Error("Target exam date must be after preparation creation date");
    }
  }
  if (typeof input.physicalPreparationEnabled !== "boolean") {
    throw new Error("physicalPreparationEnabled must be boolean");
  }
  return availability;
}

export function createCandidateProfile(input: {
  id: string;
  authUserId: string;
  displayName: string;
  createdAt: string;
}): CandidateProfile {
  assertId(input.id, "profile ID");
  assertId(input.authUserId, "auth user ID");
  if (input.id !== input.authUserId) throw new Error("Profile ID must match the authenticated user ID");
  if (typeof input.displayName !== "string" || !input.displayName.trim()
    || input.displayName.trim().length > 80) {
    throw new Error("Display name must contain 1–80 characters");
  }
  assertTimestamp(input.createdAt, "createdAt");
  return {
    id: input.id,
    authUserId: input.authUserId,
    displayName: input.displayName.trim(),
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
    version: 1
  };
}

export function updateCandidateDisplayName(
  profile: CandidateProfile,
  input: { displayName: string; expectedVersion: number; updatedAt: string }
): CandidateProfile {
  if (!profile || !Number.isInteger(profile.version) || profile.version < 1) {
    throw new Error("Candidate profile is invalid");
  }
  if (input.expectedVersion !== profile.version) throw new Error("Stale candidate profile version");
  assertTimestamp(input.updatedAt, "updatedAt");
  if (input.updatedAt < profile.updatedAt) throw new Error("Profile update timestamp cannot move backwards");
  if (typeof input.displayName !== "string" || !input.displayName.trim()
    || input.displayName.trim().length > 80) {
    throw new Error("Display name must contain 1–80 characters");
  }
  return {
    ...profile,
    displayName: input.displayName.trim(),
    updatedAt: input.updatedAt,
    version: profile.version + 1
  };
}

/** A candidate may keep historical preparations, but only one may be active. */
export function createCandidatePreparation(
  input: CreateCandidatePreparationInput,
  existing: CandidatePreparation[] = []
): CandidatePreparation {
  assertId(input.id, "preparation ID");
  assertId(input.candidateId, "candidate ID");
  if (!Array.isArray(existing)) throw new Error("Existing preparations must be an array");
  const existingIds = new Set<string>();
  for (const item of existing) {
    if (!item || typeof item !== "object") throw new Error("Existing preparation is invalid");
    assertId(item.id, "existing preparation ID");
    assertId(item.candidateId, "existing candidate ID");
    if (existingIds.has(item.id)) throw new Error("Existing preparation IDs must be unique");
    existingIds.add(item.id);
    if (!["active", "paused", "archived"].includes(item.status)) {
      throw new Error("Existing preparation has an unsupported status");
    }
    if (item.track !== "external-classic" && item.track !== "external-spv") {
      throw new Error("Existing preparation has an unsupported exam track");
    }
  }
  if (existingIds.has(input.id)) throw new Error("Preparation ID already exists");
  if (existing.some(item => item.candidateId !== input.candidateId)) {
    throw new Error("Cannot combine preparations from different candidates");
  }
  if (existing.some(item => item.status === "active")) {
    throw new Error("Candidate already has an active preparation");
  }
  const values = {
    track: input.track,
    createdAt: input.createdAt,
    targetExamDate: input.targetExamDate,
    weeklyAvailability: input.weeklyAvailability,
    weeklyTargetMinutes: input.weeklyTargetMinutes,
    physicalPreparationEnabled: input.physicalPreparationEnabled ?? false
  };
  const weeklyAvailability = validatePreparationValues(values);
  return {
    id: input.id,
    candidateId: input.candidateId,
    track: input.track,
    status: "active",
    createdAt: input.createdAt,
    updatedAt: input.createdAt,
    version: 1,
    ...(input.targetExamDate ? { targetExamDate: input.targetExamDate } : {}),
    weeklyAvailability,
    weeklyTargetMinutes: input.weeklyTargetMinutes,
    physicalPreparationEnabled: values.physicalPreparationEnabled
  };
}

export function updateCandidatePreparation(
  preparation: CandidatePreparation,
  input: {
    expectedVersion: number;
    updatedAt: string;
    patch: CandidatePreparationPatch;
  }
): CandidatePreparation {
  if (!preparation || !Number.isInteger(preparation.version) || preparation.version < 1) {
    throw new Error("Candidate preparation is invalid");
  }
  if (input.expectedVersion !== preparation.version) throw new Error("Stale preparation version");
  assertTimestamp(input.updatedAt, "updatedAt");
  if (input.updatedAt < preparation.updatedAt) throw new Error("Preparation update timestamp cannot move backwards");
  if (!input.patch || typeof input.patch !== "object" || Array.isArray(input.patch)) {
    throw new Error("Preparation patch must be an object");
  }
  const allowed = new Set(["targetExamDate", "weeklyAvailability", "weeklyTargetMinutes", "physicalPreparationEnabled"]);
  if (Object.keys(input.patch).some(key => !allowed.has(key))) {
    throw new Error("Preparation patch contains an unsupported field");
  }
  const next = {
    ...preparation,
    ...input.patch,
    createdAt: preparation.createdAt,
    updatedAt: input.updatedAt,
    version: preparation.version + 1
  };
  const weeklyAvailability = validatePreparationValues({
    track: next.track,
    createdAt: next.createdAt,
    targetExamDate: next.targetExamDate,
    weeklyAvailability: next.weeklyAvailability,
    weeklyTargetMinutes: next.weeklyTargetMinutes,
    physicalPreparationEnabled: next.physicalPreparationEnabled
  });
  return { ...next, weeklyAvailability };
}

/** Archived preparations are immutable; switch track by archiving and creating a new one. */
export function changeCandidatePreparationStatus(
  preparation: CandidatePreparation,
  input: { status: PreparationStatus; expectedVersion: number; updatedAt: string },
  otherPreparations: CandidatePreparation[] = []
): CandidatePreparation {
  if (input.expectedVersion !== preparation.version) throw new Error("Stale preparation version");
  assertTimestamp(input.updatedAt, "updatedAt");
  if (input.updatedAt < preparation.updatedAt) throw new Error("Preparation update timestamp cannot move backwards");
  if (!["active", "paused", "archived"].includes(input.status)) throw new Error("Unsupported preparation status");
  if (preparation.status === "archived" && input.status !== "archived") {
    throw new Error("Archived preparations cannot be reactivated");
  }
  if (input.status === "active" && otherPreparations.some(item =>
    item.candidateId === preparation.candidateId && item.id !== preparation.id && item.status === "active")) {
    throw new Error("Candidate already has an active preparation");
  }
  if (preparation.status === input.status) return { ...preparation };
  return {
    ...preparation,
    status: input.status,
    updatedAt: input.updatedAt,
    version: preparation.version + 1
  };
}
