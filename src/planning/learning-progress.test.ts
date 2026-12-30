import { describe, expect, it } from "vitest";
import { buildLearningProgress } from "./learning-progress";
import { recordPracticeAnswer, type PublishedPracticeQuestion } from "./practice-session";

const question: PublishedPracticeQuestion = {
  id: "Q", version: 1, track: "external-classic", chapterId: "MATH-01", difficulty: 2,
  status: "published",
  options: [{ id: "A", text: "A" }, { id: "B", text: "B" }, { id: "C", text: "C" }, { id: "D", text: "D" }],
  correctOptionId: "B", explanation: "x"
};
function answer(id: string, session: string, date: string, correct: boolean, questionId = "Q-" + id) {
  return recordPracticeAnswer({ ...question, id: questionId }, correct ? "B" : "A",
    date + "T10:00:00.000Z", id, session, correct ? undefined : "calculation");
}
const chapters = [
  { chapterId: "MATH-01", importance: 4 as const },
  { chapterId: "MATH-02", importance: 2 as const }
];

describe("buildLearningProgress", () => {
  it("aggregates scores, chapter mastery, sessions and errors", () => {
    const result = buildLearningProgress("external-classic", [
      answer("1", "S1", "2026-12-01", true), answer("2", "S1", "2026-12-01", false),
      answer("3", "S2", "2026-12-02", true)
    ], chapters, "2026-12-04");
    expect(result.totalAttempts).toBe(3);
    expect(result.correctAttempts).toBe(2);
    expect(result.accuracyPercent).toBe(67);
    expect(result.sessions).toHaveLength(2);
    expect(result.chapterAssessments).toHaveLength(2);
    expect(result.chapterAssessments.find(item => item.chapterId === "MATH-02")?.status).toBe("not-evaluated");
    expect(result.errorCounts.calculation).toBe(1);
    expect(result.trend).toBe("insufficient-data");
  });

  it("calculates objective-level evidence without treating sparse answers as mastery", () => {
    const objective = { objectiveId: "MATH-01-OBJ-01", chapterId: "MATH-01", title: "Comparer des nombres" };
    const attempts = [
      { ...answer("o1", "OS1", "2026-12-01", false, "OQ1"), learningObjectiveId: objective.objectiveId },
      { ...answer("o2", "OS1", "2026-12-01", true, "OQ2"), learningObjectiveId: objective.objectiveId },
      { ...answer("o3", "OS2", "2026-12-02", false, "OQ3"), learningObjectiveId: objective.objectiveId }
    ];
    const result = buildLearningProgress("external-classic", attempts, [chapters[0]], "2026-12-04", [objective]);
    expect(result.objectiveAssessments).toMatchObject([{
      objectiveId: objective.objectiveId, status: "needs-work", confidence: "medium",
      validAttemptCount: 3, distinctQuestionCount: 3, accuracyPercent: 33
    }]);
  });

  it("uses the latest calendar date even when answers arrive out of order", () => {
    const objective = { objectiveId: "MATH-01-OBJ-01", chapterId: "MATH-01", title: "Comparer des nombres" };
    const attempts = [
      { ...answer("newer", "S2", "2026-12-03", true), learningObjectiveId: objective.objectiveId },
      { ...answer("older", "S1", "2026-12-01", false), learningObjectiveId: objective.objectiveId }
    ];
    const result = buildLearningProgress("external-classic", attempts, [chapters[0]], "2026-12-04", [objective]);
    expect(result.objectiveAssessments[0].lastPracticedOn).toBe("2026-12-03");
  });

  it("requires repeated evidence across questions and sessions before consolidating an objective", () => {
    const objective = { objectiveId: "MATH-01-OBJ-01", chapterId: "MATH-01", title: "Comparer des nombres" };
    const attempts = [
      { ...answer("c1", "CS1", "2026-12-01", true, "CQ1"), learningObjectiveId: objective.objectiveId },
      { ...answer("c2", "CS1", "2026-12-01", true, "CQ2"), learningObjectiveId: objective.objectiveId },
      { ...answer("c3", "CS1", "2026-12-01", true, "CQ3"), learningObjectiveId: objective.objectiveId },
      { ...answer("c4", "CS2", "2026-12-02", true, "CQ4"), learningObjectiveId: objective.objectiveId },
      { ...answer("c5", "CS2", "2026-12-02", false, "CQ5"), learningObjectiveId: objective.objectiveId },
      { ...answer("c6", "CS2", "2026-12-02", false, "CQ6"), learningObjectiveId: objective.objectiveId, invalidated: true }
    ];
    const result = buildLearningProgress("external-classic", attempts, [chapters[0]], "2026-12-04", [
      objective,
      { objectiveId: "MATH-01-OBJ-02", chapterId: "MATH-01", title: "Ordonner des nombres" }
    ]);
    expect(result.objectiveAssessments.find(item => item.objectiveId === objective.objectiveId)).toMatchObject({
      status: "consolidated", validAttemptCount: 5, distinctQuestionCount: 5, accuracyPercent: 80
    });
    expect(result.objectiveAssessments.find(item => item.objectiveId === "MATH-01-OBJ-02")).toMatchObject({
      status: "not-evaluated", validAttemptCount: 0
    });
  });

  it("rejects attempts linked to an unknown or mismatched learning objective", () => {
    const item = { ...answer("1", "S", "2026-12-01", true), learningObjectiveId: "UNKNOWN" };
    expect(() => buildLearningProgress("external-classic", [item], [chapters[0]], "2026-12-04", [
      { objectiveId: "KNOWN", chapterId: "MATH-01", title: "Objectif connu" }
    ])).toThrow(/Unknown or mismatched learning objective/);
  });

  it("rejects duplicate or malformed learning objective catalogue entries", () => {
    const objective = { objectiveId: "MATH-01-OBJ-01", chapterId: "MATH-01", title: "Comparer des nombres" };
    expect(() => buildLearningProgress("external-classic", [], [chapters[0]], "2026-12-04", [objective, objective]))
      .toThrow(/unique/);
    expect(() => buildLearningProgress("external-classic", [], [chapters[0]], "2026-12-04", [
      { ...objective, chapterId: "UNKNOWN" }
    ])).toThrow(/Unknown chapter/);
    expect(() => buildLearningProgress("external-classic", [], [chapters[0]], "2026-12-04", [
      { ...objective, title: "  " }
    ])).toThrow(/title/);
  });

  it("detects a declining trend across six valid sessions", () => {
    const scores = [100, 100, 100, 50, 50, 50];
    const attempts = scores.flatMap((score, index) => [
      answer("a" + index, "S" + index, "2026-11-" + String(index + 1).padStart(2, "0"), true, "Q" + index + "a"),
      answer("b" + index, "S" + index, "2026-11-" + String(index + 1).padStart(2, "0"), score === 100, "Q" + index + "b")
    ]);
    expect(buildLearningProgress("external-classic", attempts, [chapters[0]], "2026-12-04").trend).toBe("declining");
  });

  it("excludes invalidated and interrupted attempts from every metric but keeps history", () => {
    const valid = answer("1", "S", "2026-12-01", true);
    const invalidated = { ...answer("2", "S", "2026-12-01", false), invalidated: true };
    const interrupted = { ...answer("3", "S", "2026-12-01", false), technicalInterruption: true };
    const result = buildLearningProgress("external-classic", [valid, invalidated, interrupted], [chapters[0]], "2026-12-04");
    expect(result.totalAttempts).toBe(1);
    expect(result.accuracyPercent).toBe(100);
    expect(result.sessions).toEqual([{ sessionId: "S", date: "2026-12-01", total: 1, correct: 1, accuracyPercent: 100 }]);
    expect(result.errorCounts.calculation).toBe(0);
    expect(result.history).toHaveLength(3);
    expect(result.history[1]).toMatchObject({ chapterId: "MATH-01", questionVersion: 1, selectedOptionId: "A", invalidated: true });
  });

  it("does not create a trend from sessions containing only invalid attempts", () => {
    const attempts = Array.from({ length: 6 }, (_, index) => ({
      ...answer("i" + index, "S" + index, "2026-11-" + String(index + 1).padStart(2, "0"), false),
      invalidated: true
    }));
    const result = buildLearningProgress("external-classic", attempts, [chapters[0]], "2026-12-04");
    expect(result.sessions).toHaveLength(0);
    expect(result.trend).toBe("insufficient-data");
    expect(result.errorCounts.calculation).toBe(0);
  });

  it("rejects cross-track, unknown chapter and duplicate IDs", () => {
    const item = answer("1", "S", "2026-12-01", true);
    expect(() => buildLearningProgress("external-spv", [item], chapters, "2026-12-04")).toThrow(/different exam track/);
    expect(() => buildLearningProgress("external-classic", [{ ...item, chapterId: "NO" }], chapters, "2026-12-04")).toThrow(/Unknown chapter/);
    expect(() => buildLearningProgress("external-classic", [item, item], chapters, "2026-12-04")).toThrow(/unique/);
  });
  it("summarizes a resumed session by its most recent valid answer, regardless of input order", () => {
    const first = answer("1", "S", "2026-12-01", true);
    const second = answer("2", "S", "2026-12-02", false);
    const result = buildLearningProgress("external-classic", [second, first], chapters, "2026-12-04");
    expect(result.sessions).toEqual([{ sessionId: "S", date: "2026-12-02", total: 2, correct: 1, accuracyPercent: 50 }]);
    expect(result.chapterAssessments.find(c => c.chapterId === "MATH-01")?.sessionCount).toBe(1);
    expect(result).toEqual(buildLearningProgress("external-classic", [first, second], chapters, "2026-12-04"));
  });

  it("rejects future answers and duplicate chapter configuration", () => {
    expect(() => buildLearningProgress("external-classic", [answer("1", "S", "2026-12-05", true)], chapters, "2026-12-04")).toThrow(/future/);
    expect(() => buildLearningProgress("external-classic", [], [chapters[0], chapters[0]], "2026-12-04")).toThrow(/unique/);
  });

  it("validates malformed timestamps, versions, answers and error categories", () => {
    const item = answer("1", "S", "2026-12-01", true);
    expect(() => buildLearningProgress("external-classic", [{ ...item, answeredAt: "2026-12-01T10:00:00Z" }], chapters, "2026-12-04")).toThrow(/ISO timestamp/);
    expect(() => buildLearningProgress("external-classic", [{ ...item, questionVersion: 0 }], chapters, "2026-12-04")).toThrow(/version/);
    expect(() => buildLearningProgress("external-classic", [{ ...item, correct: "yes" as unknown as boolean }], chapters, "2026-12-04")).toThrow(/correctness/);
    expect(() => buildLearningProgress("external-classic", [{ ...item, errorCategory: "other" as never }], chapters, "2026-12-04")).toThrow(/error category/);
  });
});
