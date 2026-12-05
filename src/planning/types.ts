export type ExamTrack = "external-classic" | "external-spv";
export type TaskStatus = "planned" | "completed" | "missed" | "partial";
export type ChangeType = "keep" | "remove" | "add";

export interface PlanningTask {
  id: string;
  track: ExamTrack;
  title: string;
  scheduledDate: string;
  durationMinutes: number;
  priority: number;
  required: boolean;
  status: TaskStatus;
  /** Optional pedagogical chapter link, used by generated review tasks. */
  chapterId?: string;
}

export interface PlanningInput {
  proposalId: string;
  sourcePlanVersion: number;
  track: ExamTrack;
  weekStart: string;
  availableMinutes: number;
  tasks: PlanningTask[];
  /** New candidate tasks. They are never active until explicitly approved. */
  proposedTasks?: PlanningTask[];
}

export type PlanningChange =
  | {
      taskId: string;
      type: "keep" | "remove";
      reasonCode: "preserve_completed" | "missed_not_rescheduled" | "priority_within_capacity" | "capacity_arbitration" | "required_over_capacity";
      explanation: string;
    }
  | {
      taskId: string;
      type: "add";
      reasonCode: "spaced_review_added";
      explanation: string;
      task: PlanningTask;
    };

export interface PlanningProposal {
  id: string;
  sourcePlanVersion: number;
  track: ExamTrack;
  weekStart: string;
  changes: PlanningChange[];
  alerts: string[];
  plannedMinutes: number;
  availableMinutes: number;
}

export type ProposalDecision =
  | { type: "reject" }
  | { type: "accept-all" }
  | { type: "accept-selected"; changeIds: string[] };

export interface AppliedPlanning {
  tasks: PlanningTask[];
  appliedChangeIds: string[];
}
