import { describe, expect, it } from "vitest";
import { assessChapterMastery } from "./assessment";
import { createChapterReviewTask } from "./assessment-planning";
import type { ChapterAssessmentEvidence, LearningAttempt } from "./assessment";

function attempt(
  id: string, sessionId: string, date: string, correct: boolean,
  difficulty: 1 | 2 | 3 | 4, questionId = id, extra: Partial<LearningAttempt> = {}
): LearningAttempt {
  return { track: "external-classic", id, questionId, sessionId, date, correct, difficulty, ...extra };
}

function goodEvidence(): ChapterAssessmentEvidence {
  return {
    track: "external-classic", chapterId: "MATH-04", importance: 3,
    attempts: [
      attempt("a1", "s1", "2026-11-20", true, 1, "q1"),
      attempt("a2", "s1", "2026-11-20", true, 1, "q2"),
      attempt("a3", "s1", "2026-11-20", true, 2, "q3"),
      attempt("a4", "s1", "2026-11-20", false, 2, "q4", { errorCategory: "misreading" }),
      attempt("a5", "s2", "2026-11-24", true, 2, "q5"),
      attempt("a6", "s2", "2026-11-24", true, 3, "q6"),
      attempt("a7", "s2", "2026-11-24", true, 3, "q7"),
      attempt("a8", "s2", "2026-11-24", true, 4, "q8")
    ]
  };
}

describe("assessChapterMastery", () => {
  it("does not validate mastery from one isolated correct answer", () => {
    const result = assessChapterMastery({
      track: "external-classic", chapterId: "MATH-04", importance: 3,
      attempts: [attempt("a1", "s1", "2026-11-20", true, 1)]
    }, "2026-11-25");
    expect(result.status).toBe("to-discover");
    expect(result.confidence).toBe("low");
    expect(result.masteryPercent).toBeLessThan(result.accuracyPercent);
  });

  it("requires attempts, distinct questions, sessions, difficulty and stability", () => {
    const result = assessChapterMastery(goodEvidence(), "2026-11-25");
    expect(result.status).toBe("mastered");
    expect(result.confidence).toBe("high");
    expect(result.validAttemptCount).toBe(8);
    expect(result.sessionCount).toBe(2);
  });

  it("keeps mastered chapters in spaced maintenance", () => {
    const result = assessChapterMastery(goodEvidence(), "2026-12-20");
    expect(result.status).toBe("to-review");
    expect(result.isDue).toBe(true);
    expect(result.reviewIntervalDays).toBe(21);
  });

  it("excludes invalidated questions and technical interruptions", () => {
    const evidence = goodEvidence();
    evidence.attempts.push(
      attempt("a9", "s3", "2026-11-24", true, 4, "q9", { invalidated: true }),
      attempt("a10", "s3", "2026-11-24", true, 4, "q10", { technicalInterruption: true })
    );
    expect(assessChapterMastery(evidence, "2026-11-25").validAttemptCount).toBe(8);
  });

  it("marks recurring error categories as fragile", () => {
    const evidence = goodEvidence();
    evidence.attempts[3] = attempt("a4", "s1", "2026-11-20", false, 2, "q4", { errorCategory: "calculation" });
    evidence.attempts[7] = attempt("a8", "s2", "2026-11-24", false, 4, "q8", { errorCategory: "calculation" });
    const result = assessChapterMastery(evidence, "2026-11-25");
    expect(result.status).toBe("fragile");
    expect(result.recurringErrorCategories).toEqual(["calculation"]);
  });

  it("does not let a high aggregate score hide two recent weak sessions", () => {
    const evidence = goodEvidence();
    evidence.attempts.push(
      attempt("a9", "s3", "2026-11-25", false, 4, "q9"),
      attempt("a10", "s3", "2026-11-25", false, 4, "q10")
    );
    expect(assessChapterMastery(evidence, "2026-11-25").status).not.toBe("mastered");
  });

  it("rejects duplicate attempts and future dates", () => {
    const evidence = goodEvidence();
    evidence.attempts.push({ ...evidence.attempts[0] });
    expect(() => assessChapterMastery(evidence, "2026-11-25")).toThrow(/attempt IDs/);
    expect(() => assessChapterMastery({
      track: "external-classic", chapterId: "MATH-04", importance: 3,
      attempts: [attempt("future", "s1", "2026-11-26", true, 1)]
    }, "2026-11-25")).toThrow(/future/);
  });

  it("rejects impossible dates and invalid difficulty", () => {
    expect(() => assessChapterMastery({
      track: "external-classic", chapterId: "MATH-04", importance: 3,
      attempts: [attempt("a1", "s1", "2026-02-30", true, 1)]
    }, "2026-11-25")).toThrow(/real calendar date/);
    expect(() => assessChapterMastery({
      track: "external-classic", chapterId: "MATH-04", importance: 3,
      attempts: [{ ...attempt("a1", "s1", "2026-11-20", true, 1), difficulty: 5 as 1 }]
    }, "2026-11-25")).toThrow(/difficulty/);
  });

  it("keeps confidence low when attempts repeat too few distinct questions", () => {
    const evidence = goodEvidence();
    evidence.attempts = evidence.attempts.map((item, index) => ({
      ...item, questionId: index < 7 ? "same-question" : "other-question"
    }));
    const result = assessChapterMastery(evidence, "2026-11-25");
    expect(result.confidence).toBe("low");
    expect(result.status).not.toBe("mastered");
  });

  it("uses pedagogical importance when ranking a chapter for review", () => {
    const evidence = goodEvidence();
    const normal = assessChapterMastery(evidence, "2026-11-25");
    const important = assessChapterMastery({ ...evidence, importance: 5 }, "2026-11-25");
    expect(important.priorityScore).toBeGreaterThan(normal.priorityScore);
  });

  it("is independent of the input order and deterministic", () => {
    const evidence = goodEvidence();
    const expected = assessChapterMastery(evidence, "2026-11-25");
    expect(assessChapterMastery({ ...evidence, attempts: [...evidence.attempts].reverse() }, "2026-11-25"))
      .toEqual(expected);
  });

  it("keeps classic and SPV assessments explicitly separated", () => {
    const classic = assessChapterMastery(goodEvidence(), "2026-11-25");
    const spv = assessChapterMastery({
      ...goodEvidence(), track: "external-spv", chapterId: "SPV-INC",
      attempts: goodEvidence().attempts.map((item) => ({ ...item, track: "external-spv" }))
    }, "2026-11-25");
    expect(classic.track).toBe("external-classic");
    expect(spv.track).toBe("external-spv");
    expect(spv.chapterId).toBe("SPV-INC");
  });

  it("counts a resumed session across days as one session, without inflating confidence", () => {
    const evidence = goodEvidence();
    evidence.attempts.push(attempt("a9", "s1", "2026-11-25", true, 2, "q9"));
    const result = assessChapterMastery(evidence, "2026-11-25");
    expect(result.sessionCount).toBe(2);
    expect(result.validAttemptCount).toBe(9);
    expect(result.lastPracticedOn).toBe("2026-11-25");
  });

  it("rejects an unsupported exam track", () => {
    expect(() => assessChapterMastery({
      ...goodEvidence(), track: "internal" as "external-classic"
    }, "2026-11-25")).toThrow(/track must be/);
  });

  it("rejects an attempt imported from the other exam track", () => {
    const evidence = goodEvidence();
    evidence.attempts[0] = { ...evidence.attempts[0], track: "external-spv" };
    expect(() => assessChapterMastery(evidence, "2026-11-25"))
      .toThrow(/belongs to a different exam track/);
  });


describe("createChapterReviewTask", () => {
  const options = {
    id: "review-MATH-04", title: "Révision des fractions",
    scheduledDate: "2026-12-21", durationMinutes: 25
  };

  it("creates a due review task using the assessment track and priority", () => {
    const assessment = assessChapterMastery(goodEvidence(), "2026-12-20");
    const task = createChapterReviewTask(assessment, options);
    expect(task).toMatchObject({
      id: options.id, track: "external-classic", title: options.title,
      scheduledDate: options.scheduledDate, durationMinutes: 25,
      priority: assessment.priorityScore, required: false, status: "planned"
    });
  });

  it("does not create a task before the review is due", () => {
    const assessment = assessChapterMastery(goodEvidence(), "2026-11-25");
    expect(createChapterReviewTask(assessment, options)).toBeNull();
  });

  it("preserves the SPV track and caps planner priority at 100", () => {
    const evidence = goodEvidence();
    const assessment = assessChapterMastery({
      ...evidence, track: "external-spv", chapterId: "SPV-INC",
      attempts: evidence.attempts.map((item) => ({ ...item, track: "external-spv" }))
    }, "2026-12-20");
    const task = createChapterReviewTask({ ...assessment, priorityScore: 150 }, options);
    expect(task?.track).toBe("external-spv");
    expect(task?.priority).toBe(100);
  });

  it("rejects malformed task details", () => {
    const assessment = assessChapterMastery(goodEvidence(), "2026-12-20");
    expect(() => createChapterReviewTask(assessment, { ...options, id: " bad " })).toThrow(/id/);
    expect(() => createChapterReviewTask(assessment, { ...options, scheduledDate: "2026-02-30" })).toThrow(/scheduledDate/);
    expect(() => createChapterReviewTask(assessment, { ...options, durationMinutes: 0 })).toThrow(/durationMinutes/);
  });
});

});