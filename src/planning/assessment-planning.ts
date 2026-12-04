import type { ChapterAssessment } from "./assessment";
import type { PlanningTask } from "./types";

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
