import { describe, expect, it } from "vitest";
import {
  ProgramReschedulingError,
  rescheduleProgramSession
} from "./program-rescheduling";
import type { InitialProgram, ProgramSession } from "./program";

const session = (id: string, date: string, durationMinutes: number): ProgramSession => ({
  id, track: "external-classic", date, weekNumber: date <= "2027-01-10" ? 1 : 2,
  title: id, type: "learning", durationMinutes, priority: 10
});

function makeProgram(sessions: ProgramSession[] = [
  session("move-me", "2027-01-04", 60),
  session("already-there", "2027-01-06", 30),
  session("next-week", "2027-01-11", 30)
]): InitialProgram {
  return {
    track: "external-classic",
    startDate: "2027-01-04",
    examDate: "2027-01-17",
    generatedAtVersion: 1,
    weeks: [
      {
        weekNumber: 1, phase: "foundations", startDate: "2027-01-04", endDate: "2027-01-10",
        plannedMinutes: sessions.filter(item => item.date <= "2027-01-10").reduce((sum, item) => sum + item.durationMinutes, 0),
        availableMinutes: 150,
        sessions: sessions.filter(item => item.date <= "2027-01-10")
      },
      {
        weekNumber: 2, phase: "application", startDate: "2027-01-11", endDate: "2027-01-17",
        plannedMinutes: sessions.filter(item => item.date >= "2027-01-11").reduce((sum, item) => sum + item.durationMinutes, 0),
        availableMinutes: 150,
        sessions: sessions.filter(item => item.date >= "2027-01-11")
      }
    ],
    totalPlannedMinutes: sessions.reduce((sum, item) => sum + item.durationMinutes, 0),
    totalAvailableMinutes: 300,
    warnings: [],
    unscheduledChapterIds: [],
    unscheduledReviewChapterIds: [],
    unscheduledMockExamWeeks: [],
    unscheduledOralPracticeWeeks: []
  };
}

const availability = [
  { weekday: 1, minutes: 90 },
  { weekday: 3, minutes: 90 },
  { weekday: 6, minutes: 90 }
];

function move(overrides: Partial<Parameters<typeof rescheduleProgramSession>[0]> = {}) {
  return rescheduleProgramSession({
    program: makeProgram(),
    sessionId: "move-me",
    newDate: "2027-01-06",
    availability,
    completedSessionIds: new Set<string>(),
    ...overrides
  });
}

describe("rescheduleProgramSession", () => {
  it("moves a pending session to an available date and recalculates both weeks", () => {
    const updated = move();
    expect(updated.weeks[0].sessions.find(item => item.id === "move-me")?.date).toBe("2027-01-06");
    expect(updated.weeks[0].plannedMinutes).toBe(90);
    expect(updated.totalPlannedMinutes).toBe(120);
    expect(updated.weeks[0].sessions.map(item => item.date)).toEqual(["2027-01-06", "2027-01-06"]);
  });

  it("can move a session across weeks without changing its identity", () => {
    const updated = move({ newDate: "2027-01-11" });
    const moved = updated.weeks[1].sessions.find(item => item.id === "move-me");
    expect(moved).toMatchObject({ id: "move-me", date: "2027-01-11", weekNumber: 2 });
    expect(updated.weeks[0].sessions.some(item => item.id === "move-me")).toBe(false);
    expect(updated.weeks[1].plannedMinutes).toBe(90);
  });

  it("does not mutate the source programme snapshot", () => {
    const original = makeProgram();
    const before = structuredClone(original);
    rescheduleProgramSession({
      program: original, sessionId: "move-me", newDate: "2027-01-06",
      availability, completedSessionIds: new Set()
    });
    expect(original).toEqual(before);
  });

  it("refuses to move a completed session", () => {
    expect(() => move({ completedSessionIds: new Set(["move-me"]) }))
      .toThrow(expect.objectContaining<Partial<ProgramReschedulingError>>({ code: "session_completed" }));
  });

  it("refuses a day without declared availability", () => {
    expect(() => move({ newDate: "2027-01-05" }))
      .toThrow(expect.objectContaining<Partial<ProgramReschedulingError>>({ code: "day_unavailable" }));
  });

  it("refuses a date outside the preparation period", () => {
    expect(() => move({ newDate: "2027-01-18" }))
      .toThrow(expect.objectContaining<Partial<ProgramReschedulingError>>({ code: "date_outside_program" }));
  });

  it("refuses an impossible calendar date", () => {
    expect(() => move({ newDate: "2027-02-30" }))
      .toThrow(expect.objectContaining<Partial<ProgramReschedulingError>>({ code: "invalid_date" }));
  });

  it("refuses to exceed the daily availability", () => {
    const crowded = makeProgram([
      session("move-me", "2027-01-04", 60),
      session("wed-1", "2027-01-06", 60),
      session("wed-2", "2027-01-06", 30)
    ]);
    expect(() => move({ program: crowded }))
      .toThrow(expect.objectContaining<Partial<ProgramReschedulingError>>({ code: "daily_capacity_exceeded" }));
  });

  it("refuses to exceed the weekly target even if the destination day has room", () => {
    const program = makeProgram([
      session("move-me", "2027-01-04", 60),
      session("other-1", "2027-01-06", 30)
    ]);
    expect(() => move({
      program, weeklyTargetMinutes: 80,
      availability: [{ weekday: 1, minutes: 90 }, { weekday: 3, minutes: 90 }]
    })).toThrow(expect.objectContaining<Partial<ProgramReschedulingError>>({ code: "weekly_capacity_exceeded" }));
  });

  it("refuses to exceed the destination week's remaining capacity", () => {
    const program = makeProgram([
      session("move-me", "2027-01-04", 60),
      session("other-1", "2027-01-11", 60),
      session("other-2", "2027-01-11", 60)
    ]);
    expect(() => move({ program, newDate: "2027-01-11", availability: [{ weekday: 1, minutes: 600 }, { weekday: 3, minutes: 600 }, { weekday: 6, minutes: 90 }] }))
      .toThrow(expect.objectContaining<Partial<ProgramReschedulingError>>({ code: "weekly_capacity_exceeded" }));
  });

  it("returns an unchanged clone when the requested date is already the session date", () => {
    const program = makeProgram();
    const updated = move({ program, newDate: "2027-01-04" });
    expect(updated).toEqual(program);
    expect(updated).not.toBe(program);
  });

  it("rejects unknown session IDs", () => {
    expect(() => move({ sessionId: "missing" }))
      .toThrow(expect.objectContaining<Partial<ProgramReschedulingError>>({ code: "session_not_found" }));
  });
});
