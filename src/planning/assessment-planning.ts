import type { ChapterAssessment, LearningErrorCategory } from "./assessment";
import type { LearningProgress } from "./learning-progress";
import { createWeeklyProposal } from "./engine";
import type { PlanningInput, PlanningProposal, PlanningTask } from "./types";

export interface ChapterReviewTaskOptions {
  id: string;
  title: string;
  scheduledDate: string;
  durationMinutes: number;
  required?: boolean;
}

export interface AdaptiveRevisionRecommendation {
  chapterId: string;
  taskId: string;
  status: ChapterAssessment["status"];
  confidence: ChapterAssessment["confidence"];
  accuracyPercent: number;
  recurringErrorCategories: LearningErrorCategory[];
  nextReviewOn: string;
  priorityScore: number;
  scheduledInProposal: boolean;
  reason: string;
}

export interface AdaptiveRevisionProposal {
  proposal: PlanningProposal;
  recommendations: AdaptiveRevisionRecommendation[];
  alreadyScheduledChapterIds: string[];
}

function isRealDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp)
    && new Date(timestamp).toISOString().slice(0, 10) === value;
}

const errorLabels: Record<LearningErrorCategory, string> = {
  "knowledge-gap": "lacune de connaissance",
  confusion: "confusion",
  calculation: "erreur de calcul",
  misreading: "mauvaise lecture",
  reasoning: "raisonnement",
  rushed: "précipitation"
};

const confidenceLabels = { low: "faible", medium: "moyenne", high: "élevée" } as const;

function reasonForAssessment(assessment: ChapterAssessment): string {
  const parts: string[] = [];
  if (assessment.status === "fragile") parts.push("Les résultats indiquent des acquis fragiles.");
  else if (assessment.status === "in-progress") parts.push("La maîtrise du chapitre est encore en cours d'acquisition.");
  else if (assessment.status === "to-discover") parts.push("Les données disponibles ne suffisent pas encore à confirmer les acquis.");
  else if (assessment.status === "to-review") parts.push("Une révision d'entretien est arrivée à échéance.");
  else parts.push("Une révision est arrivée à échéance.");

  if (assessment.recurringErrorCategories.length > 0) {
    parts.push(`Erreurs récurrentes déclarées : ${assessment.recurringErrorCategories.map((category) => errorLabels[category]).join(", ")}.`);
  }
  parts.push(`Réussite observée : ${assessment.accuracyPercent}% sur ${assessment.validAttemptCount} réponse(s) valide(s), avec une confiance ${confidenceLabels[assessment.confidence]}.`);
  return parts.join(" ");
}

/** Converts a due chapter assessment into a candidate planning task. */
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
  if (!options.title.trim() || options.title !== options.title.trim()) {
    throw new Error("task title must be non-empty and trimmed");
  }
  if (!isRealDate(options.scheduledDate)) {
    throw new Error("scheduledDate must be a real YYYY-MM-DD date");
  }
  if (!Number.isInteger(options.durationMinutes) || options.durationMinutes <= 0) {
    throw new Error("durationMinutes must be a positive integer");
  }
  if (options.required !== undefined && typeof options.required !== "boolean") {
    throw new Error("required must be boolean");
  }
  if (options.required === true) {
    throw new Error("Adaptive review tasks must remain optional until candidate approval");
  }

  return {
    id: options.id,
    track: assessment.track,
    chapterId: assessment.chapterId,
    title: options.title,
    scheduledDate: options.scheduledDate,
    durationMinutes: options.durationMinutes,
    priority: Math.min(100, Math.max(0, Math.round(assessment.priorityScore))),
    required: false,
    status: "planned"
  };
}

/**
 * Builds a weekly proposal from the candidate's measured progress.
 * It never changes active tasks. Every new review remains optional and must be
 * explicitly accepted through applyProposalDecision.
 */
export function createAdaptiveRevisionProposal(
  progress: LearningProgress,
  input: PlanningInput,
  optionsByChapter: Record<string, ChapterReviewTaskOptions>
): AdaptiveRevisionProposal {
  if (!progress || !Array.isArray(progress.chapterAssessments)) {
    throw new Error("A valid learning progress report is required");
  }
  if (!input || !Array.isArray(input.tasks)) {
    throw new Error("A valid planning input with active tasks is required");
  }
  if (progress.track !== input.track) {
    throw new Error("Learning progress and planning input must use the same exam track");
  }
  if (!optionsByChapter || typeof optionsByChapter !== "object" || Array.isArray(optionsByChapter)) {
    throw new Error("optionsByChapter must be an object keyed by chapter ID");
  }

  const assessmentByChapter = new Map<string, ChapterAssessment>();
  for (const assessment of progress.chapterAssessments) {
    if (!assessment || assessment.track !== input.track) {
      throw new Error("Assessment belongs to a different exam track");
    }
    if (!assessment.chapterId.trim() || assessment.chapterId !== assessment.chapterId.trim()
      || assessmentByChapter.has(assessment.chapterId)) {
      throw new Error("Assessment chapter IDs must be unique, non-empty and trimmed");
    }
    if (!Number.isFinite(assessment.priorityScore) || assessment.priorityScore < 0
      || !Number.isFinite(assessment.accuracyPercent)
      || assessment.accuracyPercent < 0 || assessment.accuracyPercent > 100
      || !Array.isArray(assessment.recurringErrorCategories)) {
      throw new Error(`Assessment values are invalid for chapter ${assessment.chapterId}`);
    }
    assessmentByChapter.set(assessment.chapterId, assessment);
  }

  const existingProposedTasks = input.proposedTasks ?? [];
  if (!Array.isArray(existingProposedTasks)) throw new Error("proposedTasks must be an array");
  const representedChapterIds = new Set<string>();
  for (const task of [...input.tasks, ...existingProposedTasks]) {
    if (task.chapterId) representedChapterIds.add(task.chapterId);
  }

  const dueAssessments = [...assessmentByChapter.values()]
    .filter((assessment) => assessment.isDue && assessment.status !== "not-evaluated")
    .sort((a, b) => b.priorityScore - a.priorityScore || a.chapterId.localeCompare(b.chapterId));

  const alreadyScheduledChapterIds = dueAssessments
    .filter((assessment) => representedChapterIds.has(assessment.chapterId))
    .map((assessment) => assessment.chapterId);

  const candidates = dueAssessments.filter((assessment) => !representedChapterIds.has(assessment.chapterId));
  const candidateIds = new Set(candidates.map((assessment) => assessment.chapterId));
  for (const chapterId of Object.keys(optionsByChapter)) {
    if (!candidateIds.has(chapterId)) {
      throw new Error(`Unexpected review task options for chapter ${chapterId}`);
    }
  }

  const proposedTasks: PlanningTask[] = [];
  for (const assessment of candidates) {
    const options = optionsByChapter[assessment.chapterId];
    if (!options) throw new Error(`Missing review task options for chapter ${assessment.chapterId}`);
    const task = createChapterReviewTask(assessment, options);
    if (!task) throw new Error(`Due assessment unexpectedly produced no review task: ${assessment.chapterId}`);
    proposedTasks.push(task);
  }

  const proposal = createWeeklyProposal({
    ...input,
    proposedTasks: [...existingProposedTasks.map((task) => ({ ...task })), ...proposedTasks]
  });

  const addedTaskIds = new Set(proposal.changes
    .filter((change) => change.type === "add")
    .map((change) => change.taskId));
  const recommendations = candidates.map((assessment): AdaptiveRevisionRecommendation => {
    const taskOptions = optionsByChapter[assessment.chapterId];
    return {
      chapterId: assessment.chapterId,
      taskId: taskOptions.id,
      status: assessment.status,
      confidence: assessment.confidence,
      accuracyPercent: assessment.accuracyPercent,
      recurringErrorCategories: [...assessment.recurringErrorCategories],
      nextReviewOn: assessment.nextReviewOn,
      priorityScore: assessment.priorityScore,
      scheduledInProposal: addedTaskIds.has(taskOptions.id),
      reason: reasonForAssessment(assessment)
    };
  });

  return { proposal, recommendations, alreadyScheduledChapterIds };
}
