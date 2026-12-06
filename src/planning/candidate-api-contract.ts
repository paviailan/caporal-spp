import type { CandidatePreparationPatch, PreparationStatus } from "./candidate-account";
import type { WeeklyAvailability } from "./program";
import type { ExamTrack } from "./types";

export class CandidateApiValidationError extends Error {
  readonly code = "invalid_request";
  constructor(message: string) {
    super(message);
    this.name = "CandidateApiValidationError";
  }
}

export interface EnsureCandidateProfileBody {
  displayName: string;
}

export interface RenameCandidateProfileBody {
  displayName: string;
  expectedVersion: number;
}

export interface StartCandidatePreparationBody {
  track: ExamTrack;
  targetExamDate?: string;
  weeklyAvailability: WeeklyAvailability[];
  weeklyTargetMinutes: number;
  physicalPreparationEnabled: boolean;
}

export interface UpdateCandidatePreparationBody {
  expectedVersion: number;
  patch: CandidatePreparationPatch;
}

export interface ChangeCandidatePreparationStatusBody {
  expectedVersion: number;
  status: PreparationStatus;
}

function fail(message: string): never {
  throw new CandidateApiValidationError(message);
}

function asObject(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return fail(`${field} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}

function exactKeys(value: Record<string, unknown>, allowed: readonly string[], field: string): void {
  const unexpected = Object.keys(value).filter(key => !allowed.includes(key));
  if (unexpected.length) fail(`${field} contains unsupported field(s): ${unexpected.join(", ")}`);
}

function requiredString(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    return fail(`${field} must contain 1–${maxLength} characters`);
  }
  return value.trim();
}

function positiveVersion(value: unknown, field = "expectedVersion"): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1) {
    return fail(`${field} must be a positive safe integer`);
  }
  return value as number;
}

function calendarDate(value: unknown, field: string): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return fail(`${field} must use YYYY-MM-DD`);
  }
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    return fail(`${field} must be a real calendar date`);
  }
  return value;
}

function parseAvailability(value: unknown): WeeklyAvailability[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 7) {
    return fail("weeklyAvailability must contain between 1 and 7 slots");
  }
  const weekdays = new Set<number>();
  const slots = value.map((raw, index) => {
    const slot = asObject(raw, `weeklyAvailability[${index}]`);
    exactKeys(slot, ["weekday", "minutes"], `weeklyAvailability[${index}]`);
    if (!Number.isInteger(slot.weekday) || (slot.weekday as number) < 0 || (slot.weekday as number) > 6) {
      return fail(`weeklyAvailability[${index}].weekday must be an integer from 0 to 6`);
    }
    if (!Number.isInteger(slot.minutes) || (slot.minutes as number) < 20 || (slot.minutes as number) > 600) {
      return fail(`weeklyAvailability[${index}].minutes must be an integer from 20 to 600`);
    }
    const weekday = slot.weekday as number;
    if (weekdays.has(weekday)) return fail("weeklyAvailability cannot contain duplicate weekdays");
    weekdays.add(weekday);
    return { weekday, minutes: slot.minutes as number };
  });
  return slots.sort((a, b) => a.weekday - b.weekday);
}

export function parseEnsureCandidateProfileBody(value: unknown): EnsureCandidateProfileBody {
  const body = asObject(value, "body");
  exactKeys(body, ["displayName"], "body");
  return { displayName: requiredString(body.displayName, "displayName", 80) };
}

export function parseRenameCandidateProfileBody(value: unknown): RenameCandidateProfileBody {
  const body = asObject(value, "body");
  exactKeys(body, ["displayName", "expectedVersion"], "body");
  return {
    displayName: requiredString(body.displayName, "displayName", 80),
    expectedVersion: positiveVersion(body.expectedVersion)
  };
}

export function parseStartCandidatePreparationBody(value: unknown): StartCandidatePreparationBody {
  const body = asObject(value, "body");
  exactKeys(body, [
    "track", "targetExamDate", "weeklyAvailability",
    "weeklyTargetMinutes", "physicalPreparationEnabled"
  ], "body");

  if (body.track !== "external-classic" && body.track !== "external-spv") {
    return fail("track must be external-classic or external-spv");
  }
  const weeklyAvailability = parseAvailability(body.weeklyAvailability);
  const weeklyTargetMinutes = body.weeklyTargetMinutes;
  const totalAvailability = weeklyAvailability.reduce((sum, slot) => sum + slot.minutes, 0);
  if (!Number.isInteger(weeklyTargetMinutes)
    || (weeklyTargetMinutes as number) < 20
    || (weeklyTargetMinutes as number) > totalAvailability) {
    return fail("weeklyTargetMinutes must be between 20 and total weekly availability");
  }
  if (body.physicalPreparationEnabled !== undefined
    && typeof body.physicalPreparationEnabled !== "boolean") {
    return fail("physicalPreparationEnabled must be boolean");
  }

  return {
    track: body.track,
    ...(body.targetExamDate === undefined ? {} : {
      targetExamDate: calendarDate(body.targetExamDate, "targetExamDate")
    }),
    weeklyAvailability,
    weeklyTargetMinutes: weeklyTargetMinutes as number,
    physicalPreparationEnabled: body.physicalPreparationEnabled ?? false
  };
}

export function parseUpdateCandidatePreparationBody(value: unknown): UpdateCandidatePreparationBody {
  const body = asObject(value, "body");
  exactKeys(body, ["expectedVersion", "patch"], "body");
  const rawPatch = asObject(body.patch, "patch");
  exactKeys(rawPatch, [
    "targetExamDate", "weeklyAvailability", "weeklyTargetMinutes", "physicalPreparationEnabled"
  ], "patch");
  if (Object.keys(rawPatch).length === 0) return fail("patch must contain at least one supported field");

  const patch: CandidatePreparationPatch = {};
  if (Object.hasOwn(rawPatch, "targetExamDate")) {
    patch.targetExamDate = calendarDate(rawPatch.targetExamDate, "patch.targetExamDate");
  }
  if (Object.hasOwn(rawPatch, "weeklyAvailability")) {
    patch.weeklyAvailability = parseAvailability(rawPatch.weeklyAvailability);
  }
  if (Object.hasOwn(rawPatch, "weeklyTargetMinutes")) {
    if (!Number.isInteger(rawPatch.weeklyTargetMinutes)
      || (rawPatch.weeklyTargetMinutes as number) < 20
      || (rawPatch.weeklyTargetMinutes as number) > 4200) {
      return fail("patch.weeklyTargetMinutes must be an integer from 20 to 4200");
    }
    patch.weeklyTargetMinutes = rawPatch.weeklyTargetMinutes as number;
  }
  if (Object.hasOwn(rawPatch, "physicalPreparationEnabled")) {
    if (typeof rawPatch.physicalPreparationEnabled !== "boolean") {
      return fail("patch.physicalPreparationEnabled must be boolean");
    }
    patch.physicalPreparationEnabled = rawPatch.physicalPreparationEnabled;
  }
  return { expectedVersion: positiveVersion(body.expectedVersion), patch };
}

export function parseChangeCandidatePreparationStatusBody(
  value: unknown
): ChangeCandidatePreparationStatusBody {
  const body = asObject(value, "body");
  exactKeys(body, ["expectedVersion", "status"], "body");
  if (!["active", "paused", "archived"].includes(body.status as string)) {
    return fail("status must be active, paused or archived");
  }
  return {
    expectedVersion: positiveVersion(body.expectedVersion),
    status: body.status as PreparationStatus
  };
}

export function parseCandidateWorkspaceQuery(value: unknown): { recentExamLimit: number } {
  const query = asObject(value, "query");
  exactKeys(query, ["recentExamLimit"], "query");
  if (query.recentExamLimit === undefined) return { recentExamLimit: 5 };
  const raw = query.recentExamLimit;
  if (typeof raw !== "string" || !/^(?:[1-9]|1\d|20)$/.test(raw)) {
    return fail("recentExamLimit must be an integer from 1 to 20");
  }
  return { recentExamLimit: Number(raw) };
}

export function parsePreparationId(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value !== value.trim() || value.length > 128) {
    return fail("preparationId must be a non-empty trimmed ID (max 128 characters)");
  }
  return value;
}
