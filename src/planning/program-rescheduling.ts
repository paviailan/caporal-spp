import type { InitialProgram, ProgramSession, ProgramWeek, WeeklyAvailability } from "./program";

export type ProgramReschedulingErrorCode =
  | "session_not_found"
  | "session_completed"
  | "invalid_date"
  | "date_outside_program"
  | "day_unavailable"
  | "daily_capacity_exceeded"
  | "weekly_capacity_exceeded";

export class ProgramReschedulingError extends Error {
  constructor(readonly code: ProgramReschedulingErrorCode, message: string) {
    super(message);
    this.name = "ProgramReschedulingError";
  }
}

function parseDate(value: string): number {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) {
    throw new ProgramReschedulingError("invalid_date", "La date doit respecter le format AAAA-MM-JJ.");
  }
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new ProgramReschedulingError("invalid_date", "La date choisie n'existe pas.");
  }
  return timestamp;
}

function weekdayOf(date: string): number {
  return new Date(parseDate(date)).getUTCDay();
}

function findWeek(program: InitialProgram, date: string): ProgramWeek | undefined {
  return program.weeks.find((week) => date >= week.startDate && date <= week.endDate);
}

function weeklyCapacity(week: ProgramWeek, availability: WeeklyAvailability[], weeklyTargetMinutes?: number): number {
  const raw = availability.reduce((sum, slot) => sum + slot.minutes, 0);
  return Math.min(raw, weeklyTargetMinutes ?? raw, week.availableMinutes);
}

function validateAvailability(availability: WeeklyAvailability[]): Map<number, number> {
  if (!Array.isArray(availability) || availability.length === 0) {
    throw new ProgramReschedulingError("day_unavailable", "Aucune disponibilité hebdomadaire n'est configurée.");
  }
  const byDay = new Map<number, number>();
  for (const slot of availability) {
    if (!slot || !Number.isInteger(slot.weekday) || slot.weekday < 0 || slot.weekday > 6
      || !Number.isInteger(slot.minutes) || slot.minutes < 20 || slot.minutes > 600
      || byDay.has(slot.weekday)) {
      throw new ProgramReschedulingError("day_unavailable", "Les disponibilités hebdomadaires sont invalides.");
    }
    byDay.set(slot.weekday, slot.minutes);
  }
  return byDay;
}

/**
 * Returns a new programme snapshot with one pending session moved to another
 * available date. It never mutates the source snapshot and refuses completed work.
 * The caller must persist the returned snapshot as a new schedule revision.
 */
export function rescheduleProgramSession(input: {
  program: InitialProgram;
  sessionId: string;
  newDate: string;
  availability: WeeklyAvailability[];
  weeklyTargetMinutes?: number;
  completedSessionIds: ReadonlySet<string>;
}): InitialProgram {
  const { program, sessionId, newDate } = input;
  const targetTimestamp = parseDate(newDate);
  const targetWeek = findWeek(program, newDate);
  if (!targetWeek || newDate < program.startDate || newDate > program.examDate) {
    throw new ProgramReschedulingError("date_outside_program", "La date doit se situer dans la période de préparation.");
  }
  const availabilityByDay = validateAvailability(input.availability);
  const dailyCapacity = availabilityByDay.get(weekdayOf(newDate));
  if (dailyCapacity === undefined) {
    throw new ProgramReschedulingError("day_unavailable", "Aucune disponibilité n'est prévue ce jour-là.");
  }
  if (input.weeklyTargetMinutes !== undefined
    && (!Number.isInteger(input.weeklyTargetMinutes) || input.weeklyTargetMinutes < 20)) {
    throw new ProgramReschedulingError("weekly_capacity_exceeded", "L'objectif hebdomadaire configuré est invalide.");
  }

  const sessions = program.weeks.flatMap((week) => week.sessions);
  const session = sessions.find((item) => item.id === sessionId);
  if (!session) throw new ProgramReschedulingError("session_not_found", "Séance introuvable dans ce programme.");
  if (input.completedSessionIds.has(sessionId)) {
    throw new ProgramReschedulingError("session_completed", "Une séance déjà réalisée ne peut pas être déplacée.");
  }
  if (session.date === newDate) return structuredClone(program);

  const destinationDayMinutes = sessions
    .filter((item) => item.date === newDate && item.id !== sessionId)
    .reduce((sum, item) => sum + item.durationMinutes, 0);
  if (destinationDayMinutes + session.durationMinutes > dailyCapacity) {
    throw new ProgramReschedulingError("daily_capacity_exceeded", "La durée de cette séance dépasse le temps disponible ce jour-là.");
  }

  const targetWeekSessions = sessions
    .filter((item) => item.date >= targetWeek.startDate && item.date <= targetWeek.endDate && item.id !== sessionId);
  const targetWeekMinutes = targetWeekSessions.reduce((sum, item) => sum + item.durationMinutes, 0);
  if (targetWeekMinutes + session.durationMinutes > weeklyCapacity(targetWeek, input.availability, input.weeklyTargetMinutes)) {
    throw new ProgramReschedulingError("weekly_capacity_exceeded", "Cette semaine ne dispose plus d'assez de temps pour accueillir la séance.");
  }

  const cloned = structuredClone(program);
  const sourceWeek = cloned.weeks.find((week) => week.sessions.some((item) => item.id === sessionId));
  const destinationWeek = cloned.weeks.find((week) => week.weekNumber === targetWeek.weekNumber);
  if (!sourceWeek || !destinationWeek) {
    throw new ProgramReschedulingError("session_not_found", "La séance ou sa semaine est introuvable.");
  }
  const moved: ProgramSession = { ...session, date: newDate, weekNumber: targetWeek.weekNumber };
  sourceWeek.sessions = sourceWeek.sessions.filter((item) => item.id !== sessionId);
  destinationWeek.sessions.push(moved);
  for (const week of cloned.weeks) {
    week.sessions.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    week.plannedMinutes = week.sessions.reduce((sum, item) => sum + item.durationMinutes, 0);
  }
  // Keep the programme snapshot's week numbering and phase labels unchanged.
  void targetTimestamp;
  return cloned;
}
