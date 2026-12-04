import type {
  AppliedPlanning,
  PlanningInput,
  PlanningProposal,
  ProposalDecision,
  PlanningTask
} from "./types";

const DAY_MS = 86_400_000;

function parseCalendarDate(value: string, field: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${field} must use YYYY-MM-DD`);
  }
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new Error(`${field} must be a real calendar date`);
  }
  return timestamp;
}

function assertValidInput(input: PlanningInput): void {
  if (!input.proposalId.trim()) throw new Error("proposalId is required");
  if (!Number.isInteger(input.sourcePlanVersion) || input.sourcePlanVersion < 1) {
    throw new Error("sourcePlanVersion must be a positive integer");
  }
  if (!Number.isInteger(input.availableMinutes) || input.availableMinutes < 0) {
    throw new Error("availableMinutes must be a non-negative integer");
  }

  const weekStartTimestamp = parseCalendarDate(input.weekStart, "weekStart");
  // The planner uses ISO weeks (Monday through Sunday).
  if (new Date(weekStartTimestamp).getUTCDay() !== 1) {
    throw new Error("weekStart must be a Monday");
  }
  const weekEnd = weekStartTimestamp + 6 * DAY_MS;
  const ids = new Set<string>();

  if (!Array.isArray(input.tasks)) throw new Error("tasks must be an array");
  for (const task of input.tasks) {
    const normalizedId = task.id.trim();
    if (!normalizedId || task.id !== normalizedId || ids.has(normalizedId)) {
      throw new Error("Task IDs must be unique and non-empty");
    }
    ids.add(normalizedId);

    if (task.track !== input.track) throw new Error("A planning input cannot mix exam tracks");
    if (!["planned", "completed", "missed", "partial"].includes(task.status)) {
      throw new Error(`Invalid status for task ${task.id}`);
    }
    if (!Number.isInteger(task.durationMinutes) || task.durationMinutes <= 0) {
      throw new Error(`Invalid duration for task ${task.id}`);
    }
    if (!Number.isFinite(task.priority) || task.priority < 0 || task.priority > 100) {
      throw new Error(`Priority for task ${task.id} must be between 0 and 100`);
    }
    if (typeof task.required !== "boolean") {
      throw new Error(`Invalid required flag for task ${task.id}`);
    }

    const taskDate = parseCalendarDate(task.scheduledDate, `scheduledDate for task ${task.id}`);
    if (taskDate < weekStartTimestamp || taskDate > weekEnd) {
      throw new Error(`Task ${task.id} is outside the planning week`);
    }
  }
}

function comparePriority(a: PlanningTask, b: PlanningTask): number {
  return Number(b.required) - Number(a.required)
    || b.priority - a.priority
    || a.scheduledDate.localeCompare(b.scheduledDate)
    || a.id.localeCompare(b.id);
}

/** Builds a deterministic proposal without mutating its input or editing completed tasks. */
export function createWeeklyProposal(input: PlanningInput): PlanningProposal {
  assertValidInput(input);
  const changes: PlanningProposal["changes"] = [];
  const alerts: string[] = [];
  const completed = input.tasks.filter((task) => task.status === "completed");
  const missed = input.tasks.filter((task) => task.status === "missed");
  const candidates = input.tasks
    .filter((task) => task.status === "planned" || task.status === "partial")
    .sort(comparePriority);

  for (const task of completed) changes.push({
    taskId: task.id, type: "keep", reasonCode: "preserve_completed",
    explanation: "Séance terminée : elle est conservée et ne peut pas être modifiée."
  });
  for (const task of missed) changes.push({
    taskId: task.id, type: "remove", reasonCode: "missed_not_rescheduled",
    explanation: "Séance manquée : elle n'est pas reportée automatiquement afin de ne pas surcharger la semaine."
  });

  const requiredMinutes = candidates.filter((task) => task.required)
    .reduce((sum, task) => sum + task.durationMinutes, 0);
  if (requiredMinutes > input.availableMinutes) {
    alerts.push(`Les tâches prioritaires obligatoires représentent ${requiredMinutes} min pour ${input.availableMinutes} min disponibles. Une intervention du candidat est nécessaire.`);
  }

  let remaining = input.availableMinutes;
  for (const task of candidates) {
    if (task.required) {
      remaining -= task.durationMinutes;
      changes.push({
        taskId: task.id, type: "keep",
        reasonCode: requiredMinutes > input.availableMinutes ? "required_over_capacity" : "priority_within_capacity",
        explanation: requiredMinutes > input.availableMinutes
          ? "Séance obligatoire conservée malgré une capacité hebdomadaire insuffisante ; le dépassement est signalé."
          : "Séance prioritaire obligatoire conservée."
      });
    } else if (task.durationMinutes <= remaining) {
      remaining -= task.durationMinutes;
      changes.push({
        taskId: task.id, type: "keep", reasonCode: "priority_within_capacity",
        explanation: "Séance conservée : sa priorité permet de la maintenir dans le temps disponible."
      });
    } else {
      changes.push({
        taskId: task.id, type: "remove", reasonCode: "capacity_arbitration",
        explanation: "Séance retirée de cette semaine : la capacité disponible est réservée aux tâches plus prioritaires. Elle pourra être reprogrammée lors d'une prochaine proposition."
      });
    }
  }

  const keptIds = new Set(changes.filter((change) => change.type === "keep").map((change) => change.taskId));
  const plannedMinutes = input.tasks
    .filter((task) => keptIds.has(task.id) && task.status !== "completed")
    .reduce((sum, task) => sum + task.durationMinutes, 0);

  return {
    id: input.proposalId, sourcePlanVersion: input.sourcePlanVersion,
    track: input.track, weekStart: input.weekStart, changes, alerts,
    plannedMinutes, availableMinutes: input.availableMinutes
  };
}

/** Applies approved changes only after validating their integrity and source version. */
export function applyProposalDecision(
  activeTasks: PlanningTask[],
  activePlanVersion: number,
  proposal: PlanningProposal,
  decision: ProposalDecision
): AppliedPlanning {
  if (decision.type === "reject") {
    return { tasks: activeTasks.map((task) => ({ ...task })), appliedChangeIds: [] };
  }
  if (activePlanVersion !== proposal.sourcePlanVersion) {
    throw new Error("Stale proposal: active plan version has changed");
  }

  const activeById = new Map<string, PlanningTask>();
  for (const task of activeTasks) {
    const id = task.id.trim();
    if (!id || task.id !== id || activeById.has(id)) throw new Error("Active task IDs must be trimmed, unique and non-empty");
    if (task.track !== proposal.track) throw new Error("Active tasks and proposal must use the same exam track");
    activeById.set(id, task);
  }

  const proposalIds = new Set<string>();
  for (const change of proposal.changes) {
    if (!change.taskId.trim() || change.taskId !== change.taskId.trim()) throw new Error("Proposal task IDs must be trimmed and non-empty");
    if (proposalIds.has(change.taskId)) throw new Error("Proposal contains duplicate task changes");
    proposalIds.add(change.taskId);
    const task = activeById.get(change.taskId);
    if (!task) throw new Error(`Proposal references unknown active task: ${change.taskId}`);
    if (change.type !== "keep" && change.type !== "remove") {
      throw new Error(`Invalid change type for task ${change.taskId}`);
    }
    if (task.status === "completed" && change.type === "remove") {
      throw new Error("A completed task cannot be removed");
    }
  }

  const selectedIds = decision.type === "accept-all"
    ? proposal.changes.map((change) => change.taskId)
    : decision.changeIds;
  if (new Set(selectedIds).size !== selectedIds.length) {
    throw new Error("Selected change IDs must be unique");
  }
  const unknownIds = selectedIds.filter((id) => !proposalIds.has(id));
  if (unknownIds.length > 0) throw new Error(`Unknown proposal change IDs: ${unknownIds.join(", ")}`);

  const selected = new Set(selectedIds);
  const changes = proposal.changes.filter((change) => selected.has(change.taskId));
  const removedIds = new Set(changes.filter((change) => change.type === "remove").map((change) => change.taskId));
  const tasks = activeTasks
    .filter((task) => task.status === "completed" || !removedIds.has(task.id))
    .map((task) => ({ ...task }));

  return { tasks, appliedChangeIds: changes.map((change) => change.taskId) };
}
