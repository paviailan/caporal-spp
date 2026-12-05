import { describe, expect, it } from "vitest";
import { applyProposalDecision, createWeeklyProposal } from "./engine";
import type { PlanningInput, PlanningTask, PlanningProposal } from "./types";

const tasks: PlanningTask[] = [
  { id: "done-1", track: "external-classic", title: "Maths terminées", scheduledDate: "2026-12-01", durationMinutes: 45, priority: 80, required: false, status: "completed" },
  { id: "missed-1", track: "external-classic", title: "Lecture manquée", scheduledDate: "2026-12-02", durationMinutes: 30, priority: 50, required: false, status: "missed" },
  { id: "required-1", track: "external-classic", title: "Examen blanc", scheduledDate: "2026-12-03", durationMinutes: 60, priority: 100, required: true, status: "planned" },
  { id: "high-1", track: "external-classic", title: "Fractions", scheduledDate: "2026-12-04", durationMinutes: 60, priority: 90, required: false, status: "planned" },
  { id: "low-1", track: "external-classic", title: "Révision secondaire", scheduledDate: "2026-12-05", durationMinutes: 45, priority: 20, required: false, status: "planned" }
];

const input: PlanningInput = {
  proposalId: "proposal-week-1", sourcePlanVersion: 3, track: "external-classic",
  weekStart: "2026-11-30", availableMinutes: 120, tasks
};

describe("createWeeklyProposal", () => {
  it("preserves completed tasks and does not reschedule missed tasks", () => {
    const proposal = createWeeklyProposal(input);
    expect(proposal.changes.find((change) => change.taskId === "done-1")?.type).toBe("keep");
    expect(proposal.changes.find((change) => change.taskId === "missed-1")?.type).toBe("remove");
  });
  it("arbitrates capacity by priority instead of shortening every task", () => {
    const proposal = createWeeklyProposal(input);
    expect(proposal.changes.find((change) => change.taskId === "required-1")?.type).toBe("keep");
    expect(proposal.changes.find((change) => change.taskId === "high-1")?.type).toBe("keep");
    expect(proposal.changes.find((change) => change.taskId === "low-1")?.type).toBe("remove");
    expect(proposal.plannedMinutes).toBe(120);
  });
  it("signals when mandatory work exceeds availability", () => {
    const proposal = createWeeklyProposal({ ...input, availableMinutes: 30 });
    expect(proposal.alerts).toHaveLength(1);
    expect(proposal.changes.find((change) => change.taskId === "required-1")?.type).toBe("keep");
  });
  it("is deterministic for identical input", () => {
    expect(createWeeklyProposal(input)).toEqual(createWeeklyProposal(input));
  });
  it("rejects duplicate task identifiers, including whitespace variants", () => {
    expect(() => createWeeklyProposal({ ...input, tasks: [...tasks, { ...tasks[0], id: " done-1 " }] })).toThrow(/unique/);
  });
  it("rejects task identifiers with surrounding whitespace", () => {
    expect(() => createWeeklyProposal({ ...input, tasks: [{ ...tasks[0], id: " done-1" }] })).toThrow(/unique and non-empty/);
  });
  it("rejects mixed exam tracks", () => {
    expect(() => createWeeklyProposal({ ...input, tasks: [{ ...tasks[0], track: "external-spv" }] })).toThrow(/mix exam tracks/);
  });
  it("rejects invalid availability and malformed dates", () => {
    expect(() => createWeeklyProposal({ ...input, availableMinutes: -1 })).toThrow(/availableMinutes/);
    expect(() => createWeeklyProposal({ ...input, weekStart: "next monday" })).toThrow(/YYYY-MM-DD/);
    expect(() => createWeeklyProposal({ ...input, weekStart: "2026-02-30" })).toThrow(/real calendar date/);
  });
  it("requires a Monday week start and tasks within that ISO week", () => {
    expect(() => createWeeklyProposal({ ...input, weekStart: "2026-12-01" })).toThrow(/Monday/);
    expect(() => createWeeklyProposal({ ...input, tasks: [...tasks, { ...tasks[0], id: "outside", scheduledDate: "2026-12-07" }] })).toThrow(/outside the planning week/);
  });
});

describe("applyProposalDecision", () => {
  const proposal = createWeeklyProposal(input);
  it("leaves active tasks unchanged when rejected", () => {
    const result = applyProposalDecision(tasks, 3, proposal, { type: "reject" });
    expect(result.tasks).toEqual(tasks);
    expect(result.appliedChangeIds).toEqual([]);
  });
  it("applies only selected changes on partial approval", () => {
    const result = applyProposalDecision(tasks, 3, proposal, { type: "accept-selected", changeIds: ["low-1"] });
    expect(result.tasks.map((task) => task.id)).not.toContain("low-1");
    expect(result.tasks.map((task) => task.id)).toContain("missed-1");
    expect(result.appliedChangeIds).toEqual(["low-1"]);
  });
  it("removes missed and deprioritized tasks only on full approval", () => {
    const result = applyProposalDecision(tasks, 3, proposal, { type: "accept-all" });
    expect(result.tasks.map((task) => task.id)).not.toContain("missed-1");
    expect(result.tasks.map((task) => task.id)).not.toContain("low-1");
    expect(result.tasks.map((task) => task.id)).toContain("done-1");
  });
  it("blocks a stale proposal", () => {
    expect(() => applyProposalDecision(tasks, 4, proposal, { type: "accept-all" })).toThrow(/Stale proposal/);
  });
  it("never deletes a completed task even if a proposal is malformed", () => {
    const malformed = { ...proposal, changes: proposal.changes.map((change) => change.taskId === "done-1" ? { ...change, type: "remove" as const } : change) } as PlanningProposal;
    expect(() => applyProposalDecision(tasks, 3, malformed, { type: "accept-all" })).toThrow(/completed task cannot be removed/);
  });
  it("rejects unknown selected change identifiers", () => {
    expect(() => applyProposalDecision(tasks, 3, proposal, { type: "accept-selected", changeIds: ["not-a-change"] })).toThrow(/Unknown proposal change IDs/);
  });
  it("rejects duplicate selections and duplicate proposal changes", () => {
    expect(() => applyProposalDecision(tasks, 3, proposal, { type: "accept-selected", changeIds: ["low-1", "low-1"] })).toThrow(/must be unique/);
    const malformed = { ...proposal, changes: [...proposal.changes, proposal.changes[0]] };
    expect(() => applyProposalDecision(tasks, 3, malformed, { type: "accept-all" })).toThrow(/duplicate task changes/);
  });
  it("rejects proposal changes for tasks absent from the active plan", () => {
    const malformed = { ...proposal, changes: [...proposal.changes, { ...proposal.changes[0], taskId: "ghost-task" }] };
    expect(() => applyProposalDecision(tasks, 3, malformed, { type: "accept-all" })).toThrow(/unknown active task/);
  });
});


describe("proposed task additions", () => {
  const review: PlanningTask = {
    id: "review-MATH-04", track: "external-classic",
    chapterId: "MATH-04", title: "Révision des fractions",
    scheduledDate: "2026-12-04", durationMinutes: 30,
    priority: 95, required: false, status: "planned"
  };
  const proposal = createWeeklyProposal({
    ...input, availableMinutes: 150, proposedTasks: [review]
  });

  it("adds a due review only to the proposal and within capacity", () => {
    expect(proposal.changes.find((change) => change.taskId === review.id))
      .toMatchObject({ type: "add", reasonCode: "spaced_review_added", task: review });
    expect(proposal.changes.find((change) => change.taskId === "low-1")?.type).toBe("remove");
    expect(proposal.plannedMinutes).toBeLessThanOrEqual(proposal.availableMinutes);
    expect(tasks.map((task) => task.id)).not.toContain(review.id);
  });

  it("applies an addition only after explicit full approval", () => {
    const result = applyProposalDecision(tasks, 3, proposal, { type: "accept-all" });
    expect(result.tasks.find((task) => task.id === review.id)).toMatchObject(review);
    expect(result.appliedChangeIds).toContain(review.id);
  });

  it("supports partial approval when the candidate also accepts the displaced task removal", () => {
    const result = applyProposalDecision(tasks, 3, proposal, {
      type: "accept-selected", changeIds: [review.id, "low-1"]
    });
    expect(result.tasks.map((task) => task.id)).toContain(review.id);
    expect(result.tasks.map((task) => task.id)).not.toContain("low-1");
    expect(result.tasks.map((task) => task.id)).toContain("high-1");
  });

  it("blocks partial approval that would exceed available time", () => {
    expect(() => applyProposalDecision(tasks, 3, proposal, {
      type: "accept-selected", changeIds: [review.id]
    })).toThrow(/exceed available planning capacity/);
  });

  it("does not add a candidate task when no capacity remains", () => {
    const noCapacity = createWeeklyProposal({
      ...input, availableMinutes: 120,
      proposedTasks: [{ ...review, priority: 70 }]
    });
    expect(noCapacity.changes.some((change) => change.taskId === review.id)).toBe(false);
    expect(noCapacity.alerts.some((alert) => alert.includes(review.title))).toBe(true);
    expect(applyProposalDecision(tasks, 3, noCapacity, { type: "accept-all" }).tasks)
      .not.toContainEqual(expect.objectContaining({ id: review.id }));
  });

  it("leaves the active plan unchanged when the proposal containing an addition is rejected", () => {
    const result = applyProposalDecision(tasks, 3, proposal, { type: "reject" });
    expect(result.tasks).toEqual(tasks);
    expect(result.appliedChangeIds).toEqual([]);
  });

  it("rejects proposed additions with duplicate IDs, another track, or an out-of-week date", () => {
    expect(() => createWeeklyProposal({ ...input, proposedTasks: [{ ...review, id: "high-1" }] }))
      .toThrow(/already exists/);
    expect(() => createWeeklyProposal({ ...input, proposedTasks: [{ ...review, track: "external-spv" }] }))
      .toThrow(/mix exam tracks/);
    expect(() => createWeeklyProposal({ ...input, proposedTasks: [{ ...review, scheduledDate: "2026-12-07" }] }))
      .toThrow(/outside the planning week/);
  });

  it("rejects a tampered addition that is already active or has the wrong track", () => {
    const change = proposal.changes.find((item) => item.taskId === review.id);
    if (!change || change.type !== "add") throw new Error("expected an addition change");
    const duplicated = { ...proposal, changes: proposal.changes.map((item) =>
      item.taskId === review.id ? { ...item, task: { ...review, id: "high-1" } } : item
    ) } as PlanningProposal;
    expect(() => applyProposalDecision(tasks, 3, duplicated, { type: "accept-all" }))
      .toThrow(/match its change ID/);
    const wrongTrack = { ...proposal, changes: proposal.changes.map((item) =>
      item.taskId === review.id ? { ...item, task: { ...review, track: "external-spv" as const } } : item
    ) } as PlanningProposal;
    expect(() => applyProposalDecision(tasks, 3, wrongTrack, { type: "accept-all" }))
      .toThrow(/same exam track/);
  });
});
