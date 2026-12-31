import { describe, expect, it } from "vitest";
import { generateInitialProgram } from "./program";
import type { InitialProgramInput, ProgramChapter } from "./program";
import type { ChapterAssessment } from "./assessment";

const chapters: ProgramChapter[] = [
  { id: "MATH-01", track: "external-classic", domain: "maths", title: "Calculs", estimatedMinutes: 120, importance: 4 },
  { id: "MATH-02", track: "external-classic", domain: "maths", title: "Fractions", estimatedMinutes: 90, importance: 5, prerequisiteIds: ["MATH-01"] },
  { id: "TEXT-01", track: "external-classic", domain: "text", title: "Compréhension", estimatedMinutes: 100, importance: 3 }
];

const base: InitialProgramInput = {
  track: "external-classic",
  startDate: "2026-12-07",
  examDate: "2027-03-31",
  planVersion: 1,
  availability: [
    { weekday: 1, minutes: 60 },
    { weekday: 3, minutes: 60 },
    { weekday: 6, minutes: 90 }
  ],
  chapters
};

describe("generateInitialProgram", () => {
  it("rebalances chapter sessions to avoid an unschedulable remainder below 20 minutes", () => {
    const program = generateInitialProgram({
      ...base,
      examDate: "2026-12-20",
      availability: [{ weekday: 1, minutes: 60 }, { weekday: 3, minutes: 60 }],
      chapters: [{
        id: "MATH-75",
        track: "external-classic",
        domain: "maths",
        title: "Chapitre de 75 minutes",
        estimatedMinutes: 75,
        importance: 4
      }]
    });
    const sessions = program.weeks.flatMap((week) => week.sessions)
      .filter((session) => session.chapterId === "MATH-75" && session.type !== "review");
    expect(program.unscheduledChapterIds).toEqual([]);
    expect(sessions.reduce((sum, session) => sum + session.durationMinutes, 0)).toBe(75);
    expect(sessions.every((session) => session.durationMinutes >= 20 && session.durationMinutes <= 60)).toBe(true);
    expect(sessions.map((session) => session.durationMinutes)).toEqual([55, 20]);
  });

  it("generates a deterministic multi-week programme within weekly availability", () => {
    const first = generateInitialProgram(base);
    expect(first).toEqual(generateInitialProgram(base));
    expect(first.weeks.length).toBeGreaterThan(2);
    for (const week of first.weeks) {
      expect(week.plannedMinutes).toBeLessThanOrEqual(week.availableMinutes);
    }
  });

  it("caps available and scheduled minutes once per calendar week across every session type", () => {
    const program = generateInitialProgram({
      ...base,
      examDate: "2027-01-03",
      weeklyTargetMinutes: 120,
      availability: [{ weekday: 1, minutes: 180 }, { weekday: 3, minutes: 180 }, { weekday: 6, minutes: 180 }],
      chapters: [{ ...chapters[0], estimatedMinutes: 20 }],
      mockExamPolicy: {
        track: "external-classic", firstWeekNumber: 2, cadenceWeeks: 2,
        parts: [{ id: "text", title: "Texte", durationMinutes: 60 }, { id: "maths", title: "Maths", durationMinutes: 60 }]
      },
      oralPreparationPolicy: {
        track: "external-classic", firstWeekNumber: 1, cadenceWeeks: 1,
        durationMinutes: 30, topics: [{ id: "motivation", title: "Motivation" }]
      }
    });
    for (const week of program.weeks) {
      expect(week.availableMinutes).toBe(120);
      expect(week.plannedMinutes).toBeLessThanOrEqual(120);
      expect(week.sessions.reduce((sum, session) => sum + session.durationMinutes, 0)).toBe(week.plannedMinutes);
      for (const date of new Set(week.sessions.map(session => session.date))) {
        expect(week.sessions.filter(session => session.date === date).reduce((sum, session) => sum + session.durationMinutes, 0)).toBeLessThanOrEqual(180);
      }
    }
    expect(program.totalAvailableMinutes).toBe(480);
    expect(program.totalPlannedMinutes).toBe(program.weeks.reduce((sum, week) => sum + week.plannedMinutes, 0));
    expect(program.weeks[1].sessions.filter(session => session.type === "mock-exam")).toHaveLength(2);
    expect(program.weeks[1].sessions.some(session => session.type === "oral-practice")).toBe(false);
  });

  it("caps partial weeks and excludes the contest day from preparation availability", () => {
    const program = generateInitialProgram({
      ...base,
      startDate: "2026-12-10", examDate: "2026-12-14",
      weeklyTargetMinutes: 90,
      availability: [{ weekday: 1, minutes: 90 }, { weekday: 3, minutes: 90 }, { weekday: 6, minutes: 60 }],
      chapters: [{ ...chapters[0], estimatedMinutes: 120 }]
    });
    expect(program.weeks.map(week => week.availableMinutes)).toEqual([60, 0]);
    expect(program.totalPlannedMinutes).toBe(60);
    expect(program.weeks.flatMap(week => week.sessions).every(session => session.date < program.examDate)).toBe(true);
    expect(program.unscheduledChapterIds).toEqual(["MATH-01"]);
  });

  it("does not stack postponed spaced reviews for the same chapter on one date", () => {
    const program = generateInitialProgram({
      ...base, examDate: "2027-02-01",
      availability: [{ weekday: 1, minutes: 180 }], weeklyTargetMinutes: 180,
      chapters: [{ ...chapters[0], estimatedMinutes: 20 }]
    });
    const reviews = program.weeks.flatMap(week => week.sessions).filter(session => session.type === "review");
    expect(reviews).toHaveLength(5);
    expect(new Set(reviews.map(session => session.date)).size).toBe(reviews.length);
  });

  it("never schedules sessions outside the preparation period or on unavailable days", () => {
    const program = generateInitialProgram(base);
    const allowed = new Set(base.availability.map((slot) => slot.weekday));
    for (const session of program.weeks.flatMap((week) => week.sessions)) {
      expect(session.date >= base.startDate && session.date < base.examDate).toBe(true);
      expect(allowed.has(new Date(`${session.date}T00:00:00.000Z`).getUTCDay())).toBe(true);
      expect(session.durationMinutes).toBeLessThanOrEqual(60);
    }
  });

  it("keeps prerequisites before dependent chapters", () => {
    const program = generateInitialProgram(base);
    const sessions = program.weeks.flatMap((week) => week.sessions);
    const prerequisiteLearning = sessions.filter((session) => session.chapterId === "MATH-01" && session.type !== "review");
    const dependentLearning = sessions.filter((session) => session.chapterId === "MATH-02" && session.type !== "review");
    const lastPrerequisite = prerequisiteLearning.at(-1);
    const firstDependent = dependentLearning[0];
    expect(lastPrerequisite).toBeDefined();
    expect(firstDependent).toBeDefined();
    expect(lastPrerequisite!.date <= firstDependent!.date).toBe(true);
    if (lastPrerequisite!.date === firstDependent!.date) {
      expect(sessions.indexOf(lastPrerequisite!)).toBeLessThan(sessions.indexOf(firstDependent!));
    }
  });

  it("reports chapters that cannot fit before the exam rather than silently dropping them", () => {
    const program = generateInitialProgram({
      ...base, examDate: "2026-12-08",
      availability: [{ weekday: 1, minutes: 30 }]
    });
    expect(program.unscheduledChapterIds.length).toBeGreaterThan(0);
    expect(program.warnings.length).toBeGreaterThan(0);
  });

  it("rejects chapters and assessments from another track", () => {
    expect(() => generateInitialProgram({
      ...base, chapters: [...chapters, {
        id: "SPV-INC", track: "external-spv", domain: "SPV", title: "Incendie",
        estimatedMinutes: 60, importance: 5
      }]
    })).toThrow(/different exam track/);
  });

  it("uses the diagnostic priority score to order chapters when evidence is available", () => {
    const program = generateInitialProgram({
      ...base,
      examDate: "2026-12-13",
      availability: [{ weekday: 1, minutes: 60 }],
      chapters: [
        { id: "A", track: "external-classic", domain: "maths", title: "Chapitre A", estimatedMinutes: 20, importance: 3 },
        { id: "Z", track: "external-classic", domain: "maths", title: "Chapitre Z", estimatedMinutes: 20, importance: 3 }
      ],
      assessments: [
        { track: "external-classic", chapterId: "A", status: "in-progress", priorityScore: 10 },
        { track: "external-classic", chapterId: "Z", status: "in-progress", priorityScore: 80 }
      ] as ChapterAssessment[]
    });
    const firstLearning = program.weeks.flatMap((week) => week.sessions)
      .find((session) => session.chapterId !== undefined);
    expect(firstLearning?.chapterId).toBe("Z");
  });

  it("preserves prerequisite order when dependent chapters share a day", () => {
    const program = generateInitialProgram({
      ...base,
      examDate: "2026-12-13",
      availability: [{ weekday: 1, minutes: 60 }],
      chapters: [
        { id: "BASE", track: "external-classic", domain: "maths", title: "Bases", estimatedMinutes: 20, importance: 1 },
        { id: "ADV", track: "external-classic", domain: "maths", title: "Avancé", estimatedMinutes: 20, importance: 5, prerequisiteIds: ["BASE"] }
      ]
    });
    const sessions = program.weeks.flatMap((week) => week.sessions);
    const baseIndex = sessions.findIndex((session) => session.chapterId === "BASE");
    const advancedIndex = sessions.findIndex((session) => session.chapterId === "ADV");
    expect(baseIndex).toBeGreaterThanOrEqual(0);
    expect(advancedIndex).toBeGreaterThan(baseIndex);
  });

  it("rejects malformed runtime chapter and mock-part payloads with validation errors", () => {
    const malformedChapter = {
      ...base,
      chapters: [null]
    } as unknown as InitialProgramInput;
    expect(() => generateInitialProgram(malformedChapter)).toThrow(/string ID, title and domain/);

    const malformedPart = {
      ...base,
      mockExamPolicy: {
        track: "external-classic",
        firstWeekNumber: 1,
        cadenceWeeks: 1,
        parts: [null]
      }
    } as unknown as InitialProgramInput;
    expect(() => generateInitialProgram(malformedPart)).toThrow(/string ID and title/);
  });

  it("rejects circular or unknown prerequisites", () => {
    expect(() => generateInitialProgram({
      ...base, chapters: [
        { ...chapters[0], prerequisiteIds: ["MATH-02"] },
        chapters[1]
      ]
    })).toThrow(/Circular chapter prerequisite/);
    expect(() => generateInitialProgram({
      ...base, chapters: [{ ...chapters[0], prerequisiteIds: ["UNKNOWN"] }]
    })).toThrow(/Unknown prerequisite/);
  });

  it("rejects invalid dates, duplicate availability days and malformed capacities", () => {
    expect(() => generateInitialProgram({ ...base, startDate: "2026-02-30" })).toThrow(/real calendar date/);
    expect(() => generateInitialProgram({ ...base, examDate: "2026-12-01" })).toThrow(/after startDate/);
    expect(() => generateInitialProgram({
      ...base, availability: [{ weekday: 1, minutes: 60 }, { weekday: 1, minutes: 90 }]
    })).toThrow(/unique/);
    expect(() => generateInitialProgram({
      ...base, availability: [{ weekday: 1, minutes: 10 }]
    })).toThrow(/between 20 and 600/);
  });

  it("assigns all four pedagogical phases on a four-week programme", () => {
    const program = generateInitialProgram({
      ...base,
      examDate: "2027-01-03",
      chapters: [{ ...chapters[0], estimatedMinutes: 20 }]
    });
    expect(program.weeks.map((week) => week.phase)).toEqual([
      "foundations", "application", "consolidation", "final-review"
    ]);
  });

  it("rejects malformed availability and assessment data before scheduling", () => {
    expect(() => generateInitialProgram({
      ...base,
      availability: [null]
    } as unknown as InitialProgramInput)).toThrow(/availability slot must be an object/);

    expect(() => generateInitialProgram({
      ...base,
      assessments: [{
        track: "external-classic",
        chapterId: "MATH-01",
        status: "unknown",
        priorityScore: 10
      } as unknown as ChapterAssessment]
    })).toThrow(/unsupported mastery status/);
  });

  it("schedules optional oral practice at the requested cadence and rotates topics", () => {
    const program = generateInitialProgram({
      ...base,
      examDate: "2027-01-03",
      availability: [{ weekday: 1, minutes: 180 }],
      chapters: [{ ...chapters[0], estimatedMinutes: 20 }],
      oralPreparationPolicy: {
        track: "external-classic",
        firstWeekNumber: 1,
        cadenceWeeks: 2,
        durationMinutes: 30,
        topics: [
          { id: "motivation", title: "Motivation" },
          { id: "environment", title: "Environnement professionnel" }
        ]
      }
    });
    const oral = program.weeks.flatMap((week) => week.sessions)
      .filter((session) => session.type === "oral-practice");
    expect(oral).toHaveLength(2);
    expect(oral.map((session) => session.weekNumber)).toEqual([1, 3]);
    expect(oral.map((session) => session.oralTopicId)).toEqual(["motivation", "environment"]);
    expect(oral.every((session) => session.durationMinutes === 30)).toBe(true);
    for (const week of program.weeks) {
      expect(week.plannedMinutes).toBeLessThanOrEqual(week.availableMinutes);
    }
  });

  it("reports oral practice weeks when remaining availability is insufficient", () => {
    const program = generateInitialProgram({
      ...base,
      examDate: "2026-12-13",
      availability: [{ weekday: 1, minutes: 30 }],
      chapters: [{ ...chapters[0], estimatedMinutes: 20 }],
      oralPreparationPolicy: {
        track: "external-classic",
        firstWeekNumber: 1,
        cadenceWeeks: 1,
        durationMinutes: 30,
        topics: [{ id: "motivation", title: "Motivation" }]
      }
    });
    expect(program.unscheduledOralPracticeWeeks).toEqual([1]);
    expect(program.warnings.some((warning) => warning.includes("préparation orale"))).toBe(true);
  });

  it("rejects cross-track and malformed oral preparation policies", () => {
    const policy = {
      track: "external-spv" as const,
      firstWeekNumber: 1,
      cadenceWeeks: 1,
      durationMinutes: 30,
      topics: [{ id: "motivation", title: "Motivation" }]
    };
    expect(() => generateInitialProgram({ ...base, oralPreparationPolicy: policy }))
      .toThrow(/different exam track/);
    expect(() => generateInitialProgram({
      ...base,
      oralPreparationPolicy: { ...policy, track: "external-classic", topics: [null] }
    } as unknown as InitialProgramInput)).toThrow(/string ID and title/);
    expect(() => generateInitialProgram({
      ...base,
      oralPreparationPolicy: { ...policy, track: "external-classic", durationMinutes: 10 }
    })).toThrow(/between 20 and 60/);
  });

  it("does not mutate the source chapter catalogue", () => {
    const before = structuredClone(chapters);
    generateInitialProgram(base);
    expect(chapters).toEqual(before);
  });

  it("schedules complete mock exams as contiguous same-day parts within available capacity", () => {
    const program = generateInitialProgram({
      ...base,
      examDate: "2027-02-28",
      availability: [
        { weekday: 1, minutes: 180 },
        { weekday: 3, minutes: 60 },
        { weekday: 6, minutes: 90 }
      ],
      chapters: [{ ...chapters[0], estimatedMinutes: 20 }],
      mockExamPolicy: {
        track: "external-classic",
        firstWeekNumber: 2,
        cadenceWeeks: 4,
        parts: [
          { id: "text", title: "Compréhension de texte", durationMinutes: 60 },
          { id: "maths", title: "Mathématiques", durationMinutes: 60 }
        ]
      }
    });
    const exams = program.weeks.flatMap((week) => week.sessions).filter((session) => session.type === "mock-exam");
    expect(exams.length).toBeGreaterThanOrEqual(2);
    const grouped = new Map<string, typeof exams>();
    for (const session of exams) {
      const group = grouped.get(session.mockExamId!) ?? [];
      group.push(session);
      grouped.set(session.mockExamId!, group);
    }
    for (const group of grouped.values()) {
      expect(group).toHaveLength(2);
      expect(new Set(group.map((session) => session.date)).size).toBe(1);
      expect(group.reduce((sum, session) => sum + session.durationMinutes, 0)).toBe(120);
      expect(group.every((session) => session.durationMinutes <= 60)).toBe(true);
    }
    for (const week of program.weeks) {
      expect(week.plannedMinutes).toBeLessThanOrEqual(week.availableMinutes);
    }
  });

  it("rejects mock exam policies from another track and malformed parts", () => {
    const policy = {
      track: "external-spv" as const,
      firstWeekNumber: 2,
      cadenceWeeks: 4,
      parts: [{ id: "inc", title: "Connaissances SPV", durationMinutes: 60 }]
    };
    expect(() => generateInitialProgram({ ...base, mockExamPolicy: policy })).toThrow(/different exam track/);
    expect(() => generateInitialProgram({
      ...base,
      mockExamPolicy: { ...policy, track: "external-classic", parts: [{ id: " ", title: "Maths", durationMinutes: 60 }] }
    })).toThrow(/unique, non-empty and trimmed/);
    expect(() => generateInitialProgram({
      ...base,
      mockExamPolicy: { ...policy, track: "external-classic", firstWeekNumber: 99 }
    })).toThrow(/exceeds the programme length/);
    expect(() => generateInitialProgram({
      ...base,
      mockExamPolicy: { ...policy, track: "external-classic", parts: [{ id: "inc", title: " Maths ", durationMinutes: 60 }] }
    })).toThrow(/trimmed title/);
  });

  it("reports mock exams that cannot fit into one contiguous available block", () => {
    const program = generateInitialProgram({
      ...base,
      examDate: "2027-01-03",
      availability: [{ weekday: 1, minutes: 60 }, { weekday: 3, minutes: 60 }],
      chapters: [{ ...chapters[0], estimatedMinutes: 20 }],
      mockExamPolicy: {
        track: "external-classic",
        firstWeekNumber: 2,
        cadenceWeeks: 1,
        parts: [
          { id: "text", title: "Texte", durationMinutes: 60 },
          { id: "maths", title: "Maths", durationMinutes: 60 }
        ]
      }
    });
    expect(program.unscheduledMockExamWeeks).toContain(2);
    expect(program.warnings.some((warning) => warning.includes("examen(s) blanc(s)"))).toBe(true);
  });

  it("assigns coherent phases on short and long preparation horizons", () => {
    const horizons = [
      { examDate: "2026-12-13", expectedWeeks: 1 },
      { examDate: "2026-12-20", expectedWeeks: 2 },
      { examDate: "2027-01-03", expectedWeeks: 4 },
      { examDate: "2027-03-07", expectedWeeks: 13 },
      { examDate: "2027-06-07", expectedWeeks: 27 },
      { examDate: "2027-12-06", expectedWeeks: 53 }
    ];
    for (const horizon of horizons) {
      const program = generateInitialProgram({
        ...base,
        examDate: horizon.examDate,
        chapters: [{ ...chapters[0], estimatedMinutes: 20 }]
      });
      expect(program.weeks).toHaveLength(horizon.expectedWeeks);
      expect(program.weeks[0].phase).toBe("foundations");
      if (horizon.expectedWeeks > 1) {
        expect(program.weeks.at(-1)?.phase).toBe("final-review");
      }
      const phaseOrder = ["foundations", "application", "consolidation", "final-review"];
      const indices = program.weeks.map((week) => phaseOrder.indexOf(week.phase));
      expect(indices).toEqual([...indices].sort((a, b) => a - b));
    }
  });

  it("schedules spaced reviews after first learning, using only remaining availability", () => {
    const program = generateInitialProgram({
      ...base,
      examDate: "2027-01-10",
      availability: [
        { weekday: 1, minutes: 60 },
        { weekday: 3, minutes: 60 },
        { weekday: 6, minutes: 90 }
      ],
      chapters: [{ ...chapters[0], estimatedMinutes: 20 }]
    });
    const sessions = program.weeks.flatMap((week) => week.sessions);
    const learning = sessions.find((session) => session.type === "learning");
    const reviews = sessions.filter((session) => session.type === "review");
    expect(learning).toBeDefined();
    expect(reviews).toHaveLength(5);
    expect(reviews.map((review) => review.id)).toEqual(expect.arrayContaining(["initial-1-review-MATH-01-d1", "initial-1-review-MATH-01-d3", "initial-1-review-MATH-01-d7", "initial-1-review-MATH-01-d14", "initial-1-review-MATH-01-d30"]));
    expect(reviews.every((review) => review.date > learning!.date)).toBe(true);
    for (const week of program.weeks) {
      expect(week.plannedMinutes).toBeLessThanOrEqual(week.availableMinutes);
    }
    for (const session of sessions) {
      expect(session.durationMinutes).toBeLessThanOrEqual(60);
    }
  });

  it("does not schedule spaced reviews for chapters whose learning was not completed", () => {
    const program = generateInitialProgram({
      ...base,
      examDate: "2026-12-08",
      availability: [{ weekday: 1, minutes: 20 }],
      chapters: [{ ...chapters[0], estimatedMinutes: 120 }]
    });
    expect(program.weeks.flatMap((week) => week.sessions).filter((s) => s.type === "review")).toHaveLength(0);
    expect(program.unscheduledChapterIds).toContain("MATH-01");
  });

  it("uses a short maintenance review for an already mastered chapter", () => {
    const mastered = {
      track: "external-classic", chapterId: "MATH-01", status: "mastered",
      priorityScore: 20
    } as ChapterAssessment;
    const program = generateInitialProgram({
      ...base,
      examDate: "2026-12-20",
      availability: [{ weekday: 1, minutes: 60 }],
      chapters: [{ ...chapters[0], estimatedMinutes: 120 }],
      assessments: [mastered]
    });
    const sessions = program.weeks.flatMap((week) => week.sessions);
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((session) => session.type === "review")).toBe(true);
    expect(program.totalPlannedMinutes).toBe(30);
    expect(sessions[0].title).toContain("Révision d’entretien");
  });


  it("uses candidate self-positioning only as a chapter priority hint", () => {
    const program = generateInitialProgram({
      ...base,
      examDate: "2027-03-31",
      selfAssessment: [
        { chapterId: "MATH-01", level: "comfortable" },
        { chapterId: "MATH-02", level: "beginner" },
        { chapterId: "TEXT-01", level: "not-started" }
      ]
    });
    const sessions = program.weeks.flatMap(week => week.sessions);
    const priority = (chapterId: string) => sessions.find(session => session.chapterId === chapterId)?.priority;
    expect(priority("MATH-01")).toBe(48);
    expect(priority("MATH-02")).toBe(76);
    expect(priority("TEXT-01")).toBe(60);
  });

  it("rejects unknown, duplicate or invalid self-assessment values", () => {
    expect(() => generateInitialProgram({ ...base, selfAssessment: [{ chapterId: "UNKNOWN", level: "beginner" }] })).toThrow(/unknown chapter/);
    expect(() => generateInitialProgram({ ...base, selfAssessment: [
      { chapterId: "MATH-01", level: "beginner" },
      { chapterId: "MATH-01", level: "comfortable" }
    ] })).toThrow(/Duplicate self-assessment/);
    expect(() => generateInitialProgram({ ...base, selfAssessment: [{ chapterId: "MATH-01", level: "expert" as "beginner" }] })).toThrow(/supported chapter ID and level/);
  });

  it("gives measured QCM assessment priority precedence over declared self-positioning", () => {
    const measured = {
      track: "external-classic", chapterId: "MATH-01", status: "fragile",
      priorityScore: 91
    } as ChapterAssessment;
    const program = generateInitialProgram({
      ...base, assessments: [measured],
      selfAssessment: [{ chapterId: "MATH-01", level: "comfortable" }]
    });
    const session = program.weeks.flatMap(week => week.sessions).find(item => item.chapterId === "MATH-01");
    expect(session?.priority).toBe(91);
  });

});