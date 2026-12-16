import { describe, expect, it } from "vitest";
import type { ChapterAssessment } from "./assessment";
import { createAdaptiveRevisionProposal } from "./assessment-planning";
import { applyProposalDecision } from "./engine";
import type { LearningProgress } from "./learning-progress";
import type { PlanningInput, PlanningTask } from "./types";

function assessment(overrides: Partial<ChapterAssessment> = {}): ChapterAssessment {
  return {
    track: "external-classic",
    chapterId: "MATH-01",
    status: "fragile",
    confidence: "high",
    masteryPercent: 42,
    accuracyPercent: 50,
    validAttemptCount: 8,
    distinctQuestionCount: 6,
    sessionCount: 3,
    difficultyLevels: [1, 2, 3],
    recurringErrorCategories: ["calculation"],
    lastPracticedOn: "2026-12-01",
    nextReviewOn: "2026-12-02",
    reviewIntervalDays: 1,
    priorityScore: 80,
    isDue: true,
    explanation: "Erreurs récurrentes",
    ...overrides
  };
}

function progress(items: ChapterAssessment[] = [assessment()]): LearningProgress {
  return {
    track: "external-classic",
    totalAttempts: 8,
    correctAttempts: 4,
    accuracyPercent: 50,
    chapterAssessments: items,
    objectiveAssessments: [],
    sessions: [],
    trend: "insufficient-data",
    errorCounts: { "knowledge-gap": 0, confusion: 0, calculation: 2, misreading: 0, reasoning: 0, rushed: 0 },
    history: []
  };
}

function planning(overrides: Partial<PlanningInput> = {}): PlanningInput {
  return {
    proposalId: "proposal-1",
    sourcePlanVersion: 3,
    track: "external-classic",
    weekStart: "2026-12-07",
    availableMinutes: 120,
    tasks: [],
    ...overrides
  };
}

const reviewOptions = {
  "MATH-01": {
    id: "review-MATH-01",
    title: "Révision ciblée — calculs",
    scheduledDate: "2026-12-08",
    durationMinutes: 30
  }
};

describe("createAdaptiveRevisionProposal", () => {
  it("turns a due fragile chapter and recurring errors into an optional proposal", () => {
    const input = planning();
    const result = createAdaptiveRevisionProposal(progress(), input, reviewOptions);
    expect(result.proposal.changes).toContainEqual(expect.objectContaining({
      taskId: "review-MATH-01",
      type: "add",
      reasonCode: "spaced_review_added"
    }));
    expect(result.recommendations[0]).toMatchObject({
      chapterId: "MATH-01",
      status: "fragile",
      recurringErrorCategories: ["calculation"],
      scheduledInProposal: true
    });
    expect(result.recommendations[0].reason).toContain("Erreurs récurrentes déclarées : erreur de calcul");
    expect(result.proposal.plannedMinutes).toBe(30);
    expect(input.tasks).toEqual([]);
  });

  it("does not duplicate a chapter already present in active or proposed tasks", () => {
    const active: PlanningTask = {
      id: "existing", track: "external-classic", chapterId: "MATH-01",
      title: "Révision existante", scheduledDate: "2026-12-08",
      durationMinutes: 20, priority: 50, required: false, status: "completed"
    };
    const result = createAdaptiveRevisionProposal(
      progress(), planning({ tasks: [active] }), {}
    );
    expect(result.alreadyScheduledChapterIds).toEqual(["MATH-01"]);
    expect(result.recommendations).toHaveLength(0);
    expect(result.proposal.changes).toContainEqual(expect.objectContaining({
      taskId: "existing", type: "keep", reasonCode: "preserve_completed"
    }));
  });

  it("keeps a due review visible when capacity prevents adding it", () => {
    const result = createAdaptiveRevisionProposal(
      progress(), planning({ availableMinutes: 0 }), reviewOptions
    );
    expect(result.recommendations[0].scheduledInProposal).toBe(false);
    expect(result.proposal.changes.some((change) => change.type === "add")).toBe(false);
    expect(result.proposal.alerts.join(" ")).toContain("non ajoutée");
  });

  it("does not propose reviews that are not due", () => {
    const result = createAdaptiveRevisionProposal(
      progress([assessment({ isDue: false })]), planning(), {}
    );
    expect(result.recommendations).toHaveLength(0);
    expect(result.proposal.changes).toHaveLength(0);
  });

  it("does not create a revision for a chapter with no learning evidence", () => {
    const result = createAdaptiveRevisionProposal(
      progress([assessment({
        status: "not-evaluated", confidence: "low", validAttemptCount: 0,
        distinctQuestionCount: 0, sessionCount: 0, accuracyPercent: 0,
        masteryPercent: 0, recurringErrorCategories: [], isDue: true
      })]),
      planning(),
      {}
    );
    expect(result.recommendations).toHaveLength(0);
    expect(result.proposal.changes).toHaveLength(0);
  });

  it("rejects cross-track progress and assessments", () => {
    expect(() => createAdaptiveRevisionProposal(
      { ...progress(), track: "external-spv" }, planning(), reviewOptions
    )).toThrow(/same exam track/);
    expect(() => createAdaptiveRevisionProposal(
      progress([assessment({ track: "external-spv" })]), planning(), reviewOptions
    )).toThrow(/different exam track/);
  });

  it("rejects duplicate chapter assessments and missing task options", () => {
    expect(() => createAdaptiveRevisionProposal(
      progress([assessment(), assessment()]), planning(), reviewOptions
    )).toThrow(/unique/);
    expect(() => createAdaptiveRevisionProposal(progress(), planning(), {})).toThrow(/Missing review task options/);
  });

  it("rejects options for unknown or already represented chapters", () => {
    expect(() => createAdaptiveRevisionProposal(
      progress(), planning(), { ...reviewOptions, "MATH-02": { ...reviewOptions["MATH-01"], id: "review-MATH-02" } }
    )).toThrow(/Unexpected review task options/);
  });

  it("rejects mandatory adaptive tasks and malformed scheduling options", () => {
    expect(() => createAdaptiveRevisionProposal(
      progress(), planning(), {
        "MATH-01": { ...reviewOptions["MATH-01"], required: true }
      }
    )).toThrow(/must remain optional/);
    expect(() => createAdaptiveRevisionProposal(
      progress(), planning(), {
        "MATH-01": { ...reviewOptions["MATH-01"], scheduledDate: "2026-02-30" }
      }
    )).toThrow(/real YYYY-MM-DD/);
  });

  it("does not change the active plan when the candidate rejects the proposal", () => {
    const active: PlanningTask[] = [{
      id: "active-1", track: "external-classic", chapterId: "MATH-02",
      title: "Séance conservée", scheduledDate: "2026-12-08",
      durationMinutes: 45, priority: 60, required: false, status: "planned"
    }];
    const snapshot = structuredClone(active);
    const result = createAdaptiveRevisionProposal(progress(), planning({ tasks: active }), reviewOptions);
    const rejected = applyProposalDecision(active, 3, result.proposal, { type: "reject" });
    expect(rejected.tasks).toEqual(snapshot);
    expect(rejected.appliedChangeIds).toEqual([]);
    expect(active).toEqual(snapshot);
  });

  it("rejects a stale proposal rather than applying a review to a newer plan", () => {
    const result = createAdaptiveRevisionProposal(progress(), planning(), reviewOptions);
    expect(() => applyProposalDecision([], 4, result.proposal, { type: "accept-all" })).toThrow(/Stale proposal/);
  });
});
