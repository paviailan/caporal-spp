import { describe, expect, it } from "vitest";
import { getTrackPedagogicalCatalog } from "./catalog";
import type { BankQuestion } from "./question-bank";
import type { ChapterAssessment } from "./assessment";
import { selectPracticeQuestions } from "./question-selection";

function makeQuestion(track: "external-classic" | "external-spv", id: string, chapterIndex = 0, difficulty: 1 | 2 | 3 | 4 = 2): BankQuestion {
  const catalog = getTrackPedagogicalCatalog(track);
  const domain = catalog.domains.find((item) => item.chapters[chapterIndex]) ?? catalog.domains[0];
  const chapter = domain.chapters[chapterIndex] ?? domain.chapters[0];
  const reviews: BankQuestion["reviews"] = [
    { stage: "source", decision: "approved", reviewerId: "reviewer-source", reviewedAt: "2026-12-01" },
    { stage: "pedagogical", decision: "approved", reviewerId: "reviewer-pedago", reviewedAt: "2026-12-01" }
  ];
  if (domain.requiresExpertValidation) {
    reviews.push({ stage: "expert", decision: "approved", reviewerId: "reviewer-expert", reviewedAt: "2026-12-01" });
  }
  return {
    id, track, domainId: domain.id, chapterId: chapter.id,
    learningObjectiveId: chapter.learningObjectiveIds[0], status: "published", currentVersion: 1,
    reviews,
    versions: [{
      version: 1, prompt: `Question ${id} ?`,
      options: [{ id: "A", text: "Réponse A" }, { id: "B", text: "Réponse B" }, { id: "C", text: "Réponse C" }, { id: "D", text: "Réponse D" }],
      correctOptionId: "B", explanation: "Explication confidentielle.", difficulty, estimatedSeconds: 45,
      sources: [{ id: `source-${id}`, type: "original-content", title: "Question originale", issuer: "Équipe pédagogique", reference: "Création interne", verifiedAt: "2026-12-01" }]
    }]
  };
}

describe("selectPracticeQuestions", () => {
  const classic = getTrackPedagogicalCatalog("external-classic");
  const classicQuestions = [
    makeQuestion("external-classic", "C-1", 0, 1),
    makeQuestion("external-classic", "C-2", 1, 2),
    makeQuestion("external-classic", "C-3", 2, 3),
    makeQuestion("external-classic", "C-4", 3, 4),
    makeQuestion("external-classic", "C-DRAFT", 4, 2)
  ];

  it("only returns published questions from the requested track", () => {
    const spv = makeQuestion("external-spv", "SPV-1");
    const result = selectPracticeQuestions([...classicQuestions, spv], { track: "external-classic", count: 10, seed: "test" });
    expect(result.questions.every((question) => question.track === "external-classic")).toBe(true);
    expect(result.questions.map((question) => question.id)).not.toContain("SPV-1");
  });

  it("excludes drafts, suspended questions and explicitly excluded IDs", () => {
    const draft = { ...classicQuestions[0], id: "DRAFT", status: "draft" as const };
    const suspended = { ...classicQuestions[0], id: "SUSPENDED", status: "suspended" as const };
    const result = selectPracticeQuestions([...classicQuestions, draft, suspended], {
      track: "external-classic", count: 20, seed: "test", excludedQuestionIds: ["C-1"]
    });
    expect(result.questions.map((question) => question.id)).not.toContain("C-1");
    expect(result.questions.map((question) => question.id)).not.toContain("DRAFT");
    expect(result.questions.map((question) => question.id)).not.toContain("SUSPENDED");
  });

  it("applies domain, chapter and difficulty filters", () => {
    const question = classicQuestions[1];
    const result = selectPracticeQuestions(classicQuestions, {
      track: "external-classic", count: 10, seed: "filters",
      domainId: question.domainId, chapterId: question.chapterId, minDifficulty: 2, maxDifficulty: 2
    });
    expect(result.questions.map((item) => item.id)).toEqual(["C-2"]);
  });

  it("returns no duplicate questions and reports a shortfall", () => {
    const result = selectPracticeQuestions(classicQuestions.slice(0, 2), {
      track: "external-classic", count: 5, seed: "short"
    });
    expect(new Set(result.questions.map((question) => question.id)).size).toBe(result.questions.length);
    expect(result.shortfall).toBe(3);
    expect(result.availableCount).toBe(2);
  });

  it("is deterministic for the same seed and varies tie-breaking with another seed", () => {
    const request = { track: "external-classic" as const, count: 3, seed: "same" };
    const first = selectPracticeQuestions(classicQuestions, request);
    const second = selectPracticeQuestions(classicQuestions, request);
    expect(first).toEqual(second);
    const another = selectPracticeQuestions(classicQuestions, { ...request, seed: "different" });
    expect(another.questions.map((question) => question.id)).not.toEqual(first.questions.map((question) => question.id));
  });

  it("prioritizes chapters with a higher learning priority while spreading a series", () => {
    const questions = [
      makeQuestion("external-classic", "LOW-A", 0),
      makeQuestion("external-classic", "LOW-B", 0),
      makeQuestion("external-classic", "HIGH-A", 1),
      makeQuestion("external-classic", "HIGH-B", 1)
    ];
    const assessments: ChapterAssessment[] = [
      { track: "external-classic", chapterId: questions[0].chapterId, status: "in-progress", confidence: "high", masteryPercent: 70, accuracyPercent: 70, validAttemptCount: 8, distinctQuestionCount: 6, sessionCount: 2, difficultyLevels: [1, 2], recurringErrorCategories: [], lastPracticedOn: "2026-12-01", nextReviewOn: "2026-12-05", reviewIntervalDays: 3, priorityScore: 2, isDue: true, explanation: "À renforcer" },
      { track: "external-classic", chapterId: questions[2].chapterId, status: "fragile", confidence: "high", masteryPercent: 45, accuracyPercent: 45, validAttemptCount: 8, distinctQuestionCount: 6, sessionCount: 2, difficultyLevels: [1, 2], recurringErrorCategories: ["calculation"], lastPracticedOn: "2026-12-01", nextReviewOn: "2026-12-02", reviewIntervalDays: 1, priorityScore: 20, isDue: true, explanation: "Prioritaire" }
    ];
    const result = selectPracticeQuestions(questions, { track: "external-classic", count: 2, seed: "priority", assessments });
    expect(result.questions[0].chapterId).toBe(questions[2].chapterId);
    expect(result.questions[1].chapterId).toBe(questions[0].chapterId);
  });

  it("never exposes the answer key, explanation, sources or editorial reviews", () => {
    const result = selectPracticeQuestions(classicQuestions.slice(0, 1), { track: "external-classic", count: 1, seed: "safe" });
    const serialized = JSON.stringify(result.questions[0]);
    expect(serialized).not.toContain("correctOptionId");
    expect(serialized).not.toContain("Explication confidentielle");
    expect(serialized).not.toContain("sources");
    expect(serialized).not.toContain("reviews");
    expect(result.questions[0].options).toHaveLength(4);
  });

  it("rejects cross-track assessments, duplicate IDs and invalid requests", () => {
    const spv = makeQuestion("external-spv", "SPV-X");
    const assessment: ChapterAssessment = {
      track: "external-spv", chapterId: spv.chapterId, status: "in-progress", confidence: "low",
      masteryPercent: 10, accuracyPercent: 10, validAttemptCount: 1, distinctQuestionCount: 1,
      sessionCount: 1, difficultyLevels: [1], recurringErrorCategories: [], lastPracticedOn: null,
      nextReviewOn: "2026-12-05", reviewIntervalDays: 1, priorityScore: 10, isDue: true, explanation: "test"
    };
    expect(() => selectPracticeQuestions(classicQuestions, { track: "external-classic", count: 1, seed: "x", assessments: [assessment] })).toThrow(/different exam track/);
    expect(() => selectPracticeQuestions(classicQuestions, { track: "external-classic", count: 1, seed: "x", excludedQuestionIds: ["C-1", "C-1"] })).toThrow(/unique/);
    expect(() => selectPracticeQuestions(classicQuestions, { track: "external-classic", count: 0, seed: "x" })).toThrow(/count/);
    expect(() => selectPracticeQuestions(classicQuestions, { track: "external-classic", count: 1, seed: "x", minDifficulty: 4, maxDifficulty: 2 })).toThrow(/cannot exceed/);
  });
});
