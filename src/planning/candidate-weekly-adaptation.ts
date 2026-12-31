import { createHash } from "node:crypto";
import type { CandidatePreparation } from "./candidate-account";
import type { CandidateProgramRecord, CandidateProgramSessionState } from "./candidate-program-service";
import type { LearningProgress } from "./learning-progress";
import { buildCandidateWeeklyReview, type WeeklyReviewSuggestion } from "./candidate-weekly-review";
import type { InitialProgram, ProgramSession } from "./program";

type Input = { today: string; preparation: CandidatePreparation; approved: CandidateProgramRecord;
  states: CandidateProgramSessionState[]; progress: LearningProgress; planVersion: number };
export type WeeklyAdaptation = {
  sourceProgramId: string; sourcePlanVersion: number; proposedOn: string;
  sourceFingerprint: string; preparationVersion: number;
  beforeMinutes: number; afterMinutes: number; budgetMinutes: number;
  additions: { sessionId: string; chapterId: string; title: string; date: string; minutes: number; reason: string; replaces?: WeeklyReviewSuggestion["replaces"] }[];
};

/** Add in free slots or replace a strictly future lower-priority review.
 * The original snapshot stays intact; all retained states are copied. */
export function buildWeeklyAdaptation(input: Input): InitialProgram | null {
  const { today, preparation, approved, states, progress, planVersion } = input;
  if (planVersion <= approved.planVersion || !Number.isInteger(planVersion)) throw new Error("Invalid weekly adaptation version");
  const review = buildCandidateWeeklyReview(input);
  const old = approved.program;
  const sourceSessions = old.weeks.flatMap(w => w.sessions);
  const stateById = new Map(states.map(s => [s.sessionId, s]));
  if (new Set(sourceSessions.map(s=>s.id)).size !== sourceSessions.length ||
    sourceSessions.some(s => {
      const row = stateById.get(s.id);
      return !row || row.originalDate !== s.date || row.scheduledDate !== s.date ||
        row.title !== s.title || row.sessionType !== s.type || row.durationMinutes !== s.durationMinutes;
    })) throw new Error("Weekly adaptation conflicts with the original session snapshots");
  // Include all current state fields, sorted so repository return order does not matter.
  const sourceFingerprint = createHash("sha256").update(JSON.stringify(states.map(s => [
    s.sessionId,s.status,s.originalDate,s.scheduledDate,s.title,s.sessionType,s.durationMinutes,
    s.actualDurationMinutes ?? null,s.completedAt ?? null,s.updatedAt
  ]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))))).digest("hex");
  const weeks = old.weeks.map(w=>({...w,sessions:[...w.sessions]}));
  const additions: WeeklyAdaptation["additions"] = [];
  for (const suggestion of review.suggestions) {
    const week = weeks.find(w=>w.startDate<=suggestion.date && suggestion.date<=w.endDate);
    const netMinutes = suggestion.minutes - (suggestion.replaces?.minutes ?? 0);
    if (!week || week.plannedMinutes + netMinutes > week.availableMinutes) continue;
    if (suggestion.replaces && !week.sessions.some(s=>s.id===suggestion.replaces?.sessionId)) throw new Error("Missing replacement source");
    const sessionId = `weekly-${planVersion}-${suggestion.chapterId}-${suggestion.date}`;
    if (stateById.has(sessionId)) throw new Error("Duplicate weekly adaptation session");
    const title = "Révision ciblée · " + suggestion.title;
    const session: ProgramSession = { id:sessionId, track:approved.track, date:suggestion.date,
      weekNumber:week.weekNumber, chapterId:suggestion.chapterId, title, type:"review",
      durationMinutes:suggestion.minutes, priority:Math.min(100,progress.chapterAssessments.find(c=>c.chapterId===suggestion.chapterId)?.priorityScore ?? 0) };
    if (suggestion.replaces) week.sessions = week.sessions.filter(s=>s.id!==suggestion.replaces?.sessionId);
    week.sessions.push(session);
    week.sessions.sort((a,b)=>a.date.localeCompare(b.date));
    week.plannedMinutes += netMinutes;
    additions.push({sessionId,chapterId:suggestion.chapterId,title,date:suggestion.date,minutes:suggestion.minutes,reason:suggestion.reason,...(suggestion.replaces ? {replaces:suggestion.replaces} : {})});
  }
  if (!additions.length) return null;
  const extra = additions.reduce((sum,s)=>sum+s.minutes-(s.replaces?.minutes ?? 0),0);
  return {...old,weeks,generatedAtVersion:planVersion,totalPlannedMinutes:old.totalPlannedMinutes+extra,
    weeklyAdaptation:{sourceProgramId:approved.id,sourcePlanVersion:approved.planVersion,proposedOn:today,
      sourceFingerprint,preparationVersion:preparation.version,beforeMinutes:review.currentReservedMinutes,
      afterMinutes:review.currentReservedMinutes+extra,budgetMinutes:review.weeklyBudget,additions}};
}
