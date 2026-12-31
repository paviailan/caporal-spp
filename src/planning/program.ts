import type { ChapterAssessment } from "./assessment";
import type { ExamTrack } from "./types";
import type { WeeklyAdaptation } from "./candidate-weekly-adaptation";

export interface ProgramChapter {
  id: string;
  track: ExamTrack;
  domain: string;
  title: string;
  estimatedMinutes: number;
  importance: 1 | 2 | 3 | 4 | 5;
  prerequisiteIds?: string[];
}

export interface WeeklyAvailability {
  /** JavaScript weekday: 0 = Sunday, 1 = Monday, ..., 6 = Saturday. */
  weekday: number;
  minutes: number;
}

export type ProgramSessionType = "learning" | "practice" | "review" | "mock-exam" | "oral-practice";
export type ProgramPhase = "foundations" | "application" | "consolidation" | "final-review";

export interface ProgramSession {
  id: string;
  track: ExamTrack;
  date: string;
  weekNumber: number;
  chapterId?: string;
  title: string;
  type: ProgramSessionType;
  mockExamId?: string;
  examPartId?: string;
  oralTopicId?: string;
  durationMinutes: number;
  priority: number;
}

export interface ProgramWeek {
  weekNumber: number;
  phase: ProgramPhase;
  startDate: string;
  endDate: string;
  plannedMinutes: number;
  availableMinutes: number;
  sessions: ProgramSession[];
}

export interface InitialProgram {
  track: ExamTrack;
  startDate: string;
  examDate: string;
  generatedAtVersion: number;
  weeks: ProgramWeek[];
  totalPlannedMinutes: number;
  totalAvailableMinutes: number;
  warnings: string[];
  unscheduledChapterIds: string[];
  unscheduledReviewChapterIds: string[];
  unscheduledMockExamWeeks: number[];
  unscheduledOralPracticeWeeks: number[];
  /** Optional provenance for candidate-generated snapshots; older plans have no metadata. */
  positioning?: { basis: "self-reported" | "mixed"; objectiveDiagnosticSessionId?: string };
  weeklyAdaptation?: WeeklyAdaptation;
}

export interface MockExamPart {
  id: string;
  title: string;
  durationMinutes: number;
}

export interface MockExamPolicy {
  track: ExamTrack;
  firstWeekNumber: number;
  cadenceWeeks: number;
  parts: MockExamPart[];
}

export interface OralPreparationTopic {
  id: string;
  title: string;
}

export interface OralPreparationPolicy {
  track: ExamTrack;
  firstWeekNumber: number;
  cadenceWeeks: number;
  durationMinutes: number;
  topics: OralPreparationTopic[];
}

export interface InitialProgramInput {
  track: ExamTrack;
  startDate: string;
  examDate: string;
  planVersion: number;
  availability: WeeklyAvailability[];
  weeklyTargetMinutes?: number;
  chapters: ProgramChapter[];
  assessments?: ChapterAssessment[];
  /** Declarative candidate self-positioning. Used only to prioritize chapters, never as measured mastery. */
  selfAssessment?: { chapterId: string; level: "not-started" | "beginner" | "developing" | "comfortable" }[];
  /** Objective diagnostic results prioritize only; never imply certified mastery. */
  objectivePriorities?: { chapterId: string; accuracyPercent: number }[];
  mockExamPolicy?: MockExamPolicy;
  oralPreparationPolicy?: OralPreparationPolicy;
}

const DAY_MS = 86_400_000;
const MAX_SESSION_MINUTES = 60;
/** Provisional pedagogical intervals; to be calibrated against candidate outcomes. */
export const SPACED_REVIEW_INTERVALS_DAYS = [1, 3, 7, 14, 30] as const;
const MASTERED_REVIEW_INTERVALS_DAYS = [21, 42] as const;
const REVIEW_SESSION_MINUTES = 20;

function parseDate(value: string, field: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`${field} must use YYYY-MM-DD`);
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
    throw new Error(`${field} must be a real calendar date`);
  }
  return timestamp;
}

function dateString(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function assertTrack(track: string): asserts track is ExamTrack {
  if (track !== "external-classic" && track !== "external-spv") {
    throw new Error("Unsupported exam track");
  }
}

function orderChapters(chapters: ProgramChapter[], priorities: Map<string, number>): ProgramChapter[] {
  const byId = new Map(chapters.map((chapter) => [chapter.id, chapter]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const ordered: ProgramChapter[] = [];

  const visit = (chapter: ProgramChapter) => {
    if (visited.has(chapter.id)) return;
    if (visiting.has(chapter.id)) throw new Error(`Circular chapter prerequisite involving ${chapter.id}`);
    visiting.add(chapter.id);
    for (const prerequisiteId of [...(chapter.prerequisiteIds ?? [])].sort()) {
      const prerequisite = byId.get(prerequisiteId);
      if (!prerequisite) throw new Error(`Unknown prerequisite ${prerequisiteId} for chapter ${chapter.id}`);
      visit(prerequisite);
    }
    visiting.delete(chapter.id);
    visited.add(chapter.id);
    ordered.push(chapter);
  };

  const roots = [...chapters].sort((a, b) =>
    (priorities.get(b.id) ?? 0) - (priorities.get(a.id) ?? 0)
    || b.importance - a.importance
    || a.id.localeCompare(b.id)
  );
  for (const chapter of roots) visit(chapter);
  return ordered;
}

/**
 * Builds a deterministic first study programme from a validated chapter catalogue
 * and recurring weekly availability. This is a draft generator: callers must
 * persist it as a proposal and obtain candidate approval before activation.
 */
export function generateInitialProgram(input: InitialProgramInput): InitialProgram {
  if (!input || typeof input !== "object") throw new Error("input must be an object");
  assertTrack(input.track);
  const start = parseDate(input.startDate, "startDate");
  const exam = parseDate(input.examDate, "examDate");
  if (exam <= start) throw new Error("examDate must be after startDate");
  if (!Number.isInteger(input.planVersion) || input.planVersion < 1) {
    throw new Error("planVersion must be a positive integer");
  }
  if (!Array.isArray(input.availability) || input.availability.length === 0) {
    throw new Error("At least one weekly availability slot is required");
  }
  const availabilityByDay = new Map<number, number>();
  for (const slot of input.availability) {
    if (!slot || typeof slot !== "object") throw new Error("Each availability slot must be an object");
    if (!Number.isInteger(slot.weekday) || slot.weekday < 0 || slot.weekday > 6) {
      throw new Error("availability weekday must be between 0 and 6");
    }
    if (!Number.isInteger(slot.minutes) || slot.minutes < 20 || slot.minutes > 600) {
      throw new Error("availability minutes must be between 20 and 600");
    }
    if (availabilityByDay.has(slot.weekday)) throw new Error("Availability weekdays must be unique");
    availabilityByDay.set(slot.weekday, slot.minutes);
  }
  if (input.weeklyTargetMinutes !== undefined
    && (!Number.isInteger(input.weeklyTargetMinutes) || input.weeklyTargetMinutes < 20)) {
    throw new Error("weeklyTargetMinutes must be at least 20");
  }
  if (!Array.isArray(input.chapters) || input.chapters.length === 0) {
    throw new Error("At least one chapter is required");
  }

  const chapterIds = new Set<string>();
  for (const chapter of input.chapters) {
    if (!chapter || typeof chapter !== "object"
      || typeof chapter.id !== "string"
      || typeof chapter.title !== "string"
      || typeof chapter.domain !== "string") {
      throw new Error("Each chapter must have a string ID, title and domain");
    }
    if (!chapter.id.trim() || chapter.id !== chapter.id.trim() || chapterIds.has(chapter.id)) {
      throw new Error("Chapter IDs must be unique, non-empty and trimmed");
    }
    chapterIds.add(chapter.id);
    assertTrack(chapter.track);
    if (chapter.track !== input.track) throw new Error("Cannot mix chapters from different exam tracks");
    if (!chapter.title.trim() || !chapter.domain.trim()) throw new Error(`Chapter ${chapter.id} needs a title and domain`);
    if (!Number.isInteger(chapter.estimatedMinutes) || chapter.estimatedMinutes < 20) {
      throw new Error(`estimatedMinutes for ${chapter.id} must be at least 20`);
    }
    if (![1, 2, 3, 4, 5].includes(chapter.importance)) {
      throw new Error(`importance for ${chapter.id} must be between 1 and 5`);
    }
    if (chapter.prerequisiteIds !== undefined) {
      if (!Array.isArray(chapter.prerequisiteIds)
        || chapter.prerequisiteIds.some((id) => typeof id !== "string" || !id.trim() || id !== id.trim())) {
        throw new Error(`Prerequisites for chapter ${chapter.id} must be non-empty, trimmed IDs`);
      }
      if (new Set(chapter.prerequisiteIds).size !== chapter.prerequisiteIds.length) {
        throw new Error(`Duplicate prerequisites for chapter ${chapter.id}`);
      }
    }
  }

  if (input.assessments !== undefined && !Array.isArray(input.assessments)) {
    throw new Error("assessments must be an array when provided");
  }
  const assessmentByChapter = new Map<string, ChapterAssessment>();
  for (const assessment of input.assessments ?? []) {
    if (!assessment || typeof assessment !== "object"
      || typeof assessment.chapterId !== "string"
      || (assessment.track !== "external-classic" && assessment.track !== "external-spv")) {
      throw new Error("Each assessment must have a supported track and chapter ID");
    }
    if (assessment.track !== input.track) throw new Error("Cannot mix assessments from different exam tracks");
    if (!["not-evaluated", "to-discover", "in-progress", "fragile", "mastered", "to-review"].includes(assessment.status)) {
      throw new Error(`Assessment for chapter ${assessment.chapterId} has an unsupported mastery status`);
    }
    if (typeof assessment.priorityScore !== "number" || !Number.isFinite(assessment.priorityScore) || assessment.priorityScore < 0) {
      throw new Error(`Assessment for chapter ${assessment.chapterId} needs a finite non-negative priority score`);
    }
    if (!assessment.chapterId.trim() || assessment.chapterId !== assessment.chapterId.trim()) {
      throw new Error("Assessment chapter IDs must be non-empty and trimmed");
    }
    if (!chapterIds.has(assessment.chapterId)) throw new Error(`Assessment references unknown chapter ${assessment.chapterId}`);
    if (assessmentByChapter.has(assessment.chapterId)) throw new Error(`Duplicate assessment for chapter ${assessment.chapterId}`);
    assessmentByChapter.set(assessment.chapterId, assessment);
  }

  if (input.selfAssessment !== undefined && !Array.isArray(input.selfAssessment)) {
    throw new Error("selfAssessment must be an array when provided");
  }
  const selfAssessmentByChapter = new Map<string, "not-started" | "beginner" | "developing" | "comfortable">();
  for (const item of input.selfAssessment ?? []) {
    if (!item || typeof item !== "object" || typeof item.chapterId !== "string"
      || !["not-started", "beginner", "developing", "comfortable"].includes(item.level)) {
      throw new Error("Each self-assessment must have a supported chapter ID and level");
    }
    if (!item.chapterId.trim() || item.chapterId !== item.chapterId.trim()) {
      throw new Error("Self-assessment chapter IDs must be non-empty and trimmed");
    }
    if (!chapterIds.has(item.chapterId)) throw new Error(`Self-assessment references unknown chapter ${item.chapterId}`);
    if (selfAssessmentByChapter.has(item.chapterId)) throw new Error(`Duplicate self-assessment for chapter ${item.chapterId}`);
    selfAssessmentByChapter.set(item.chapterId, item.level);
  }

  const objectiveByChapter = new Map<string, number>();
  if (input.objectivePriorities !== undefined && !Array.isArray(input.objectivePriorities)) {
    throw new Error("objectivePriorities must be an array");
  }
  for (const item of input.objectivePriorities ?? []) {
    if (!item || !chapterIds.has(item.chapterId) || !Number.isInteger(item.accuracyPercent)
      || item.accuracyPercent < 0 || item.accuracyPercent > 100 || objectiveByChapter.has(item.chapterId)) {
      throw new Error("Invalid objective diagnostic priority");
    }
    objectiveByChapter.set(item.chapterId, item.accuracyPercent);
  }
  const selfAssessmentAdjustment = {
    "not-started": 24,
    beginner: 16,
    developing: 8,
    comfortable: 0
  } as const;
  const priorities = new Map<string, number>();
  for (const chapter of input.chapters) {
    const assessment = assessmentByChapter.get(chapter.id);
    const selfLevel = selfAssessmentByChapter.get(chapter.id);
    const declared = selfLevel ? selfAssessmentAdjustment[selfLevel] : 0;
    const accuracy = objectiveByChapter.get(chapter.id);
    // Initial measured evidence carries more weight than the candidate's
    // perception but never changes estimated effort or mastery status.
    const positioning = accuracy === undefined ? declared : Math.round(declared * 0.25 + (100 - accuracy) * 0.24 * 0.75);
    const priority = assessment ? assessment.priorityScore : chapter.importance * 12 + positioning;
    priorities.set(chapter.id, Math.max(0, Math.min(100, priority)));
  }
  const orderedChapters = orderChapters(input.chapters, priorities);
  if (input.mockExamPolicy) {
    const policy = input.mockExamPolicy;
    if (policy.track !== input.track) throw new Error("Mock exam policy belongs to a different exam track");
    if (!Number.isInteger(policy.firstWeekNumber) || policy.firstWeekNumber < 1) {
      throw new Error("mockExamPolicy.firstWeekNumber must be a positive integer");
    }
    if (!Number.isInteger(policy.cadenceWeeks) || policy.cadenceWeeks < 1) {
      throw new Error("mockExamPolicy.cadenceWeeks must be a positive integer");
    }
    if (!Array.isArray(policy.parts) || policy.parts.length === 0) {
      throw new Error("mockExamPolicy must contain at least one exam part");
    }
    const partIds = new Set<string>();
    for (const part of policy.parts) {
      if (!part || typeof part !== "object"
        || typeof part.id !== "string" || typeof part.title !== "string") {
        throw new Error("Each mock exam part must have a string ID and title");
      }
      if (!part.id.trim() || part.id !== part.id.trim() || partIds.has(part.id)) {
        throw new Error("Mock exam part IDs must be unique, non-empty and trimmed");
      }
      partIds.add(part.id);
      if (!part.title.trim() || part.title !== part.title.trim()) throw new Error(`Mock exam part ${part.id} needs a trimmed title`);
      if (!Number.isInteger(part.durationMinutes) || part.durationMinutes < 20 || part.durationMinutes > 60) {
        throw new Error(`Mock exam part ${part.id} duration must be between 20 and 60 minutes`);
      }
    }
    if (policy.parts.reduce((sum, part) => sum + part.durationMinutes, 0) > 600) {
      throw new Error("A mock exam cannot exceed 600 minutes");
    }
  }

  if (input.oralPreparationPolicy) {
    const policy = input.oralPreparationPolicy;
    if (policy.track !== input.track) throw new Error("Oral preparation policy belongs to a different exam track");
    if (!Number.isInteger(policy.firstWeekNumber) || policy.firstWeekNumber < 1) {
      throw new Error("oralPreparationPolicy.firstWeekNumber must be a positive integer");
    }
    if (!Number.isInteger(policy.cadenceWeeks) || policy.cadenceWeeks < 1) {
      throw new Error("oralPreparationPolicy.cadenceWeeks must be a positive integer");
    }
    if (!Number.isInteger(policy.durationMinutes) || policy.durationMinutes < 20 || policy.durationMinutes > 60) {
      throw new Error("oralPreparationPolicy.durationMinutes must be between 20 and 60");
    }
    if (!Array.isArray(policy.topics) || policy.topics.length === 0) {
      throw new Error("oralPreparationPolicy must contain at least one topic");
    }
    const topicIds = new Set<string>();
    for (const topic of policy.topics) {
      if (!topic || typeof topic !== "object" || typeof topic.id !== "string" || typeof topic.title !== "string") {
        throw new Error("Each oral preparation topic must have a string ID and title");
      }
      if (!topic.id.trim() || topic.id !== topic.id.trim() || topicIds.has(topic.id)) {
        throw new Error("Oral preparation topic IDs must be unique, non-empty and trimmed");
      }
      topicIds.add(topic.id);
      if (!topic.title.trim() || topic.title !== topic.title.trim()) {
        throw new Error(`Oral preparation topic ${topic.id} needs a trimmed title`);
      }
    }
  }

  const weeks: ProgramWeek[] = [];
  let totalAvailableMinutes = 0;
  let totalPlannedMinutes = 0;
  const effortByChapter = new Map(orderedChapters.map((chapter) => {
    const status = assessmentByChapter.get(chapter.id)?.status;
    const effort = status === "mastered" || status === "to-review"
      ? Math.max(20, Math.ceil(chapter.estimatedMinutes * 0.25))
      : chapter.estimatedMinutes;
    return [chapter.id, effort];
  }));
  let chapterIndex = 0;
  let remainingChapterMinutes = orderedChapters[0]
    ? effortByChapter.get(orderedChapters[0].id) ?? orderedChapters[0].estimatedMinutes
    : 0;
  const unscheduledChapterIds: string[] = [];
  const unscheduledReviewChapterIds: string[] = [];
  const unscheduledMockExamWeeks: number[] = [];
  const unscheduledOralPracticeWeeks: number[] = [];
  const completionDateByChapter = new Map<string, number>();
  const remainingMinutesByDate = new Map<string, number>();
  const warnings: string[] = [];
  let currentWeekNumber = 0;
  let week: ProgramWeek | null = null;
  const weeklyRaw = [...availabilityByDay.values()].reduce((sum, minutes) => sum + minutes, 0);
  const weeklyBudget = Math.min(weeklyRaw, input.weeklyTargetMinutes ?? weeklyRaw);
  let weeklyRemaining = 0;

  for (let day = start; day <= exam; day += DAY_MS) {
    const weekday = new Date(day).getUTCDay();
    if (weekday === 1 || week === null) {
      currentWeekNumber += 1;
      const monday = weekday === 1 ? day : day - ((weekday + 6) % 7) * DAY_MS;
      const weekEnd = Math.min(monday + 6 * DAY_MS, exam);
      week = {
        weekNumber: currentWeekNumber,
        phase: "foundations",
        startDate: dateString(Math.max(start, monday)),
        endDate: dateString(weekEnd),
        plannedMinutes: 0,
        availableMinutes: 0,
        sessions: []
      };
      weeks.push(week);
      weeklyRemaining = weeklyBudget;
    }

    // The contest day is not a study slot. Keep the calendar week in the
    // snapshot but allocate no workload on the day of the exam.
    const dayMinutes = day < exam ? (availabilityByDay.get(weekday) ?? 0) : 0;
    if (dayMinutes === 0 || !week) continue;
    // Capacity is the sum of actual available days, capped once per week.
    // It must not be reconstructed from the unused learning budget each day:
    // that would count the same residual minutes multiple times.
    const capacityIncrease = Math.min(dayMinutes, weeklyBudget - week.availableMinutes);
    week.availableMinutes += capacityIncrease;
    totalAvailableMinutes += capacityIncrease;
    let dayRemaining = dayMinutes;

    while (dayRemaining >= 20 && weeklyRemaining >= 20 && chapterIndex < orderedChapters.length) {
      const chapter = orderedChapters[chapterIndex];
      let duration = Math.min(MAX_SESSION_MINUTES, dayRemaining, weeklyRemaining, remainingChapterMinutes);
      const remainder = remainingChapterMinutes - duration;
      // Never strand a sub-20-minute tail: rebalance this session so that the
      // remaining part can be scheduled as a valid future session.
      if (remainder > 0 && remainder < 20) duration -= 20 - remainder;
      if (duration < 20) break;
      const assessment = assessmentByChapter.get(chapter.id);
      const status = assessment?.status;
      const type = status === "mastered" || status === "to-review" ? "review"
        : status === "fragile" || status === "in-progress" ? "practice" : "learning";
      const sessionIndex = week.sessions.length + 1;
      week.sessions.push({
        id: `initial-${input.planVersion}-w${currentWeekNumber}-${chapter.id}-${sessionIndex}`,
        track: input.track,
        date: dateString(day),
        weekNumber: currentWeekNumber,
        chapterId: chapter.id,
        title: type === "practice" ? `Renforcement · ${chapter.title}`
          : type === "review" ? `Révision d’entretien · ${chapter.title}`
            : `Découverte · ${chapter.title}`,
        type,
        durationMinutes: duration,
        priority: priorities.get(chapter.id) ?? 0
      });
      week.plannedMinutes += duration;
      totalPlannedMinutes += duration;
      dayRemaining -= duration;
      weeklyRemaining -= duration;
      remainingChapterMinutes -= duration;
      if (remainingChapterMinutes === 0) {
        completionDateByChapter.set(chapter.id, day);
        chapterIndex += 1;
        const nextChapter = orderedChapters[chapterIndex];
        remainingChapterMinutes = nextChapter
          ? effortByChapter.get(nextChapter.id) ?? nextChapter.estimatedMinutes
          : 0;
      }
    }
    remainingMinutesByDate.set(dateString(day), dayRemaining);
  }

  // Assign broad pedagogical phases from the programme's total duration.
  // Phase labels guide the candidate; they do not imply content that is not yet scheduled.
  for (let index = 0; index < weeks.length; index += 1) {
    const totalWeeks = weeks.length;
    const midpointRatio = (index + 0.5) / totalWeeks;
    weeks[index].phase = totalWeeks === 1
      ? "foundations"
      : index === totalWeeks - 1
        ? "final-review"
        : totalWeeks >= 4 && index === totalWeeks - 2
          ? "consolidation"
          : midpointRatio >= 0.35 ? "application" : "foundations";
  }

  // Schedule full-length mock exams before optional spaced reviews so reviews cannot
  // consume the only contiguous block that a timed exam requires.
  if (input.mockExamPolicy) {
    const policy = input.mockExamPolicy;
    if (policy.firstWeekNumber > weeks.length) throw new Error("mockExamPolicy.firstWeekNumber exceeds the programme length");
    for (let weekNumber = policy.firstWeekNumber; weekNumber <= weeks.length; weekNumber += policy.cadenceWeeks) {
      const targetWeek = weeks[weekNumber - 1];
      if (!targetWeek) continue;
      const totalExamMinutes = policy.parts.reduce((sum, part) => sum + part.durationMinutes, 0);
      let scheduled = false;
      for (let day = parseDate(targetWeek.startDate, "mock exam week start");
        day <= parseDate(targetWeek.endDate, "mock exam week end"); day += DAY_MS) {
        const date = dateString(day);
        const remaining = remainingMinutesByDate.get(date) ?? 0;
        if (remaining < totalExamMinutes) continue;
        if (targetWeek.plannedMinutes + totalExamMinutes > targetWeek.availableMinutes) continue;
        const mockExamId = `mock-${input.planVersion}-w${weekNumber}`;
        for (const part of policy.parts) {
          targetWeek.sessions.push({
            id: `${mockExamId}-${part.id}`,
            track: input.track,
            date,
            weekNumber,
            title: `Examen blanc · ${part.title}`,
            type: "mock-exam",
            mockExamId,
            examPartId: part.id,
            durationMinutes: part.durationMinutes,
            priority: 100
          });
        }
        targetWeek.plannedMinutes += totalExamMinutes;
        totalPlannedMinutes += totalExamMinutes;
        remainingMinutesByDate.set(date, remaining - totalExamMinutes);
        scheduled = true;
        break;
      }
      if (!scheduled) unscheduledMockExamWeeks.push(weekNumber);
    }
  }

  // Schedule spaced retrieval only after the chapter's first learning pass is complete.
  // Remaining capacity is reused; no extra workload is placed on unavailable days.
  const reviewCandidates = orderedChapters
    .flatMap((chapter) => {
      const completedOn = completionDateByChapter.get(chapter.id);
      if (completedOn === undefined) return [];
      const status = assessmentByChapter.get(chapter.id)?.status;
      const intervals = status === "mastered" || status === "to-review"
        ? MASTERED_REVIEW_INTERVALS_DAYS
        : SPACED_REVIEW_INTERVALS_DAYS;
      return intervals.map((offsetDays) => ({
        chapter,
        dueDate: completedOn + offsetDays * DAY_MS,
        offsetDays
      }));
    })
    .sort((a, b) => a.dueDate - b.dueDate
      || (priorities.get(b.chapter.id) ?? 0) - (priorities.get(a.chapter.id) ?? 0)
      || a.chapter.id.localeCompare(b.chapter.id)
      || a.offsetDays - b.offsetDays);

  const lastReviewDateByChapter = new Map<string, number>();
  const weekByDate = new Map<string, ProgramWeek>();
  for (const item of weeks) {
    for (let day = parseDate(item.startDate, "week start"); day <= parseDate(item.endDate, "week end"); day += DAY_MS) {
      weekByDate.set(dateString(day), item);
    }
  }
  for (const candidate of reviewCandidates) {
    let scheduled = false;
    // If a review had to be postponed, avoid stacking the next one for
    // the same chapter on that day. Spread retrieval over distinct days.
    const earliest = Math.max(candidate.dueDate, (lastReviewDateByChapter.get(candidate.chapter.id) ?? -Infinity) + DAY_MS);
    for (let day = earliest; day < exam; day += DAY_MS) {
      const date = dateString(day);
      const remaining = remainingMinutesByDate.get(date) ?? 0;
      if (remaining < REVIEW_SESSION_MINUTES) continue;
      const targetWeek = weekByDate.get(date);
      if (!targetWeek || targetWeek.plannedMinutes + REVIEW_SESSION_MINUTES > targetWeek.availableMinutes) continue;
      targetWeek.sessions.push({
        id: `initial-${input.planVersion}-review-${candidate.chapter.id}-d${candidate.offsetDays}`,
        track: input.track,
        date,
        weekNumber: targetWeek.weekNumber,
        chapterId: candidate.chapter.id,
        title: `Révision espacée · ${candidate.chapter.title}`,
        type: "review",
        durationMinutes: REVIEW_SESSION_MINUTES,
        priority: priorities.get(candidate.chapter.id) ?? 0
      });
      targetWeek.plannedMinutes += REVIEW_SESSION_MINUTES;
      totalPlannedMinutes += REVIEW_SESSION_MINUTES;
      remainingMinutesByDate.set(date, remaining - REVIEW_SESSION_MINUTES);
      lastReviewDateByChapter.set(candidate.chapter.id, day);
      scheduled = true;
      break;
    }
    if (!scheduled) unscheduledReviewChapterIds.push(candidate.chapter.id);
  }

  // Optional oral preparation uses remaining capacity only after learning, mock exams AND spaced
  // reviews. Existing written work is unchanged and declared capacity is respected.
  if (input.oralPreparationPolicy) {
    const policy = input.oralPreparationPolicy;
    if (policy.firstWeekNumber > weeks.length) {
      throw new Error("oralPreparationPolicy.firstWeekNumber exceeds the programme length");
    }
    let topicIndex = 0;
    for (let weekNumber = policy.firstWeekNumber; weekNumber <= weeks.length; weekNumber += policy.cadenceWeeks) {
      const targetWeek = weeks[weekNumber - 1];
      if (!targetWeek || parseDate(targetWeek.startDate, "oral practice week start") >= exam) continue;
      let scheduled = false;
      for (let day = parseDate(targetWeek.startDate, "oral practice week start");
        day <= parseDate(targetWeek.endDate, "oral practice week end"); day += DAY_MS) {
        const date = dateString(day);
        const remaining = remainingMinutesByDate.get(date) ?? 0;
        if (remaining < policy.durationMinutes) continue;
        if (targetWeek.plannedMinutes + policy.durationMinutes > targetWeek.availableMinutes) continue;
        const topic = policy.topics[topicIndex % policy.topics.length];
        targetWeek.sessions.push({
          id: `oral-${input.planVersion}-w${weekNumber}-${topic.id}`,
          track: input.track,
          date,
          weekNumber,
          title: `Préparation orale · ${topic.title}`,
          type: "oral-practice",
          oralTopicId: topic.id,
          durationMinutes: policy.durationMinutes,
          priority: 60
        });
        targetWeek.plannedMinutes += policy.durationMinutes;
        totalPlannedMinutes += policy.durationMinutes;
        remainingMinutesByDate.set(date, remaining - policy.durationMinutes);
        topicIndex += 1;
        scheduled = true;
        break;
      }
      if (!scheduled) unscheduledOralPracticeWeeks.push(weekNumber);
    }
  }

  // Keep insertion order for sessions on the same day. The learning pass is
  // prerequisite-ordered; mock-exam parts are inserted together; reviews and then oral practice follow.
  // Sorting by priority here could incorrectly move a dependent chapter ahead of
  // its prerequisite when both are scheduled on the same date.
  for (const item of weeks) {
    item.sessions.sort((a, b) => a.date.localeCompare(b.date));
  }
  const uniqueUnscheduledReviewChapterIds = [...new Set(unscheduledReviewChapterIds)];
  if (unscheduledMockExamWeeks.length > 0) {
    warnings.push(`Aucun créneau continu suffisant pour ${unscheduledMockExamWeeks.length} examen(s) blanc(s) prévu(s).`);
  }
  if (unscheduledOralPracticeWeeks.length > 0) {
    warnings.push(`Aucune séance de préparation orale n'a pu être placée pour ${unscheduledOralPracticeWeeks.length} semaine(s).`);
  }
  if (uniqueUnscheduledReviewChapterIds.length > 0) {
    warnings.push(`${uniqueUnscheduledReviewChapterIds.length} chapitre(s) ont au moins une révision espacée impossible à placer avant le concours.`);
  }

  if (chapterIndex < orderedChapters.length) {
    unscheduledChapterIds.push(...orderedChapters.slice(chapterIndex).map((chapter) => chapter.id));
    warnings.push(`${unscheduledChapterIds.length} chapitre(s) ne peuvent pas être entièrement planifiés avant la date du concours avec les disponibilités indiquées.`);
  }
  if (totalPlannedMinutes === 0) warnings.push("Aucune séance n'a pu être planifiée : vérifie les disponibilités et la période.");
  if (weeks.length < 2) warnings.push("La période est courte : un programme de préparation complet peut nécessiter un délai plus long.");

  return {
    track: input.track,
    startDate: input.startDate,
    examDate: input.examDate,
    generatedAtVersion: input.planVersion,
    weeks,
    totalPlannedMinutes,
    totalAvailableMinutes,
    warnings,
    unscheduledChapterIds,
    unscheduledReviewChapterIds: uniqueUnscheduledReviewChapterIds,
    unscheduledMockExamWeeks,
    unscheduledOralPracticeWeeks
  };
}
