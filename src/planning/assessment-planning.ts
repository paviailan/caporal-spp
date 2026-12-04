import type { ChapterAssessment } from "./assessment";
import type { PlanningInput, PlanningProposal, PlanningTask } from "./types";
import { createWeeklyProposal } from "./engine";

export interface ChapterReviewTaskOptions {
  id: string;
  title: string;
  scheduledDate: string;
  durationMinutes: number;
  required?: boolean;
}

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp)
    && new Date(timestamp).toISOString().slice(0, 10) === value;
}

/**
 * Converts a due chapter assessment into a candidate planning task.
 * It does not modify an active plan; the weekly planner still creates a proposal
 * and the candidate must approve any resulting change.
 */
export function createChapterReviewTask(
  assessment: ChapterAssessment,
  options: ChapterReviewTaskOptions
): PlanningTask | null {
  if (!assessment.isDue) return null;
  if (assessment.track !== "external-classic" && assessment.track !== "external-spv") {
    throw new Error("assessment must have a supported exam track");
  }
  if (!options.id.trim() || options.id !== options.id.trim()) {
    throw new Error("task id must be non-empty and trimmed");
  }
  if (!options.title.trim()) throw new Error("task title is required");
  if (!isRealDate(options.scheduledDate)) {
    throw new Error("scheduledDate must be a real YYYY-MM-DD date");
  }
  if (!Number.isInteger(options.durationMinutes) || options.durationMinutes <= 0) {
    throw new Error("durationMinutes must be a positive integer");
  }
  if (options.required !== undefined && typeof options.required !== "boolean") {
    throw new Error("required must be boolean");
  }

  return {
    id: options.id,
    track: assessment.track,
    chapterId: assessment.chapterId,
    title: options.title.trim(),
    scheduledDate: options.scheduledDate,
    durationMinutes: options.durationMinutes,
    priority: Math.min(100, Math.max(0, Math.round(assessment.priorityScore))),
    required: options.required ?? false,
    status: "planned"
  };
}

/**
 * Bridges chapter-level mastery assessments into the existing weekly proposal
 * flow. Due reviews are candidates only: createWeeklyProposal decides capacity,
 * and applyProposalDecision still requires the candidate's explicit approval.
 *
 * Assessments from another track are rejected rather than silently ignored.
 * A chapter already represented in this week's active/proposed tasks is not
 * duplicated.
 */
export function createWeeklyProposalWithChapterReviews(
  input: PlanningInput,
  assessments: ChapterAssessment[],
  optionsByChapter: Record<string, ChapterReviewTaskOptions>
): PlanningProposal {
  if (!Array.isArray(assessments)) throw new Error("assessments must be an array");

  const seenChapters = new Set<string>();
  const existingChapterIds = new Set(
    [...input.tasks, ...(input.proposedTasks ?? [])]
      .map((task) => task.chapterId)
      .filter((chapterId): chapterId is string => Boolean(chapterId))
  );

  const dueAssessments = [...assessments]
    .sort((a, b) => a.chapterId.localeCompare(b.chapterId));

  const generatedTasks: PlanningTask[] = [];
  for (const assessment of dueAssessments) {
    if (assessment.track !== input.track) {
      throw new Error("Assessment and weekly planning input must use the same exam track");
    }
    if (!assessment.chapterId.trim() || assessment.chapterId !== assessment.chapterId.trim()) {
      throw new Error("Assessment chapterId must be non-empty and trimmed");
    }
    if (seenChapters.has(assessment.chapterId)) {
      throw new Error(`Duplicate chapter assessment: ${assessment.chapterId}`);
    }
    seenChapters.add(assessment.chapterId);

    if (!assessment.isDue || existingChapterIds.has(assessment.chapterId)) continue;
    const options = optionsByChapter[assessment.chapterId];
    if (!options) {
      throw new Error(`Missing review task options for due chapter: ${assessment.chapterId}`);
    }
    const task = createChapterReviewTask(assessment, options);
    if (task) generatedTasks.push(task);
  }

  return createWeeklyProposal({
    ...input,
    proposedTasks: [...(input.proposedTasks ?? []), ...generatedTasks]
  });
}
