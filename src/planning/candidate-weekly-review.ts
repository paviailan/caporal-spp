import type { CandidatePreparation } from "./candidate-account";
import type { CandidateProgramRecord, CandidateProgramSessionState } from "./candidate-program-service";
import type { LearningProgress } from "./learning-progress";
import { getTrackPedagogicalCatalog } from "./catalog";

const DAY = 86_400_000;
function dateMs(date: string): number {
  const ms = Date.parse(date + "T00:00:00.000Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(ms) || new Date(ms).toISOString().slice(0,10) !== date) throw new Error("Invalid weekly review date");
  return ms;
}
const dateString = (ms: number) => new Date(ms).toISOString().slice(0,10);
export interface WeeklyReviewSuggestion {
  chapterId: string;
  title: string;
  date: string;
  minutes: number;
  accuracyPercent: number;
  validAttempts: number;
  confidence: "low" | "medium" | "high";
  reason: string;
  replaces?: { sessionId: string; chapterId: string; title: string; date: string; minutes: number; reason: string };
}

/** Read-only review, not a plan revision. Never creates or moves an active session. */
export function buildCandidateWeeklyReview(input: {
  today: string;
  preparation: CandidatePreparation;
  approved: CandidateProgramRecord;
  states: CandidateProgramSessionState[];
  progress: LearningProgress;
}) {
  const { today, preparation, approved, states, progress } = input;
  if (preparation.status !== "active" || approved.status !== "approved"
    || approved.preparationId !== preparation.id || approved.candidateId !== preparation.candidateId
    || approved.track !== preparation.track || progress.track !== preparation.track
    || approved.program.track !== preparation.track) throw new Error("Weekly review must match the active candidate programme and track");
  const now = dateMs(today);
  const monday = now - ((new Date(now).getUTCDay()+6)%7)*DAY;
  const previousStart = dateString(monday-7*DAY);
  const previousEnd = dateString(monday-DAY);
  const currentStart = dateString(monday);
  const currentEnd = dateString(monday+6*DAY);
  const sessions = approved.program.weeks.flatMap(week => week.sessions);
  const stateById = new Map(states.map(state => [state.sessionId,state]));
  if (stateById.size !== states.length || states.some(state => state.programId !== approved.id)
    || states.length !== sessions.length || sessions.some(session => !stateById.has(session.id))) throw new Error("Session tracking is incomplete");
  const current = states.filter(state => state.scheduledDate >= currentStart && state.scheduledDate <= currentEnd);
  const previous = states.filter(state => state.scheduledDate >= previousStart && state.scheduledDate <= previousEnd);
  const completed = previous.filter(state => state.status === "completed");
  const validAnswers = progress.history.filter(item => item.date >= previousStart && item.date <= previousEnd && !item.invalidated && !item.technicalInterruption);
  const correct = validAnswers.filter(item => item.correct).length;
  const chapters = getTrackPedagogicalCatalog(preparation.track).domains.flatMap(domain => domain.chapters);
  const titles = new Map(chapters.map(chapter => [chapter.id, chapter.title] as const));
  const prerequisites = new Set(chapters.flatMap(chapter => chapter.prerequisiteIds));
  const alreadyScheduled = new Set(sessions.filter(session => {
    const state = stateById.get(session.id)!;
    return state.scheduledDate >= today && state.scheduledDate <= currentEnd && state.status === "pending";
  }).map(session => session.chapterId));
  const dayAvailability = new Map(preparation.weeklyAvailability.map(slot => [slot.weekday, slot.minutes]));
  const reserved = (state: CandidateProgramSessionState) => Math.max(state.durationMinutes, state.actualDurationMinutes ?? 0);
  // Reserve all planned work, including missed/skipped, rather than automatically reallocating it.
  const currentReservedMinutes = current.reduce((sum,state) => sum + reserved(state),0);
  const weeklyBudget = Math.min(preparation.weeklyTargetMinutes, preparation.weeklyAvailability.reduce((sum,slot)=>sum+slot.minutes,0));
  let weeklyFree = Math.max(0,weeklyBudget-currentReservedMinutes);
  const slots: { date: string; free: number }[] = [];
  for (let ms=now; ms<=monday+6*DAY; ms+=DAY) {
    const date = dateString(ms);
    if (date < approved.startDate || date >= approved.targetExamDate) continue;
    const free = (dayAvailability.get(new Date(ms).getUTCDay()) ?? 0) - current.filter(state=>state.scheduledDate === date).reduce((sum,state)=>sum+reserved(state),0);
    if (free >= 20) slots.push({date,free});
  }
  const due = progress.chapterAssessments.filter(chapter => chapter.isDue && chapter.validAttemptCount>0
    && chapter.status !== "not-evaluated" && titles.has(chapter.chapterId) && chapter.track === preparation.track)
    .sort((a,b)=>b.priorityScore-a.priorityScore || a.chapterId.localeCompare(b.chapterId));
  const suggestions: WeeklyReviewSuggestion[] = [];
  const replaced = new Set<string>();
  const dueIds = new Set(due.map(chapter=>chapter.chapterId));
  // A substitution is deliberately more conservative than an addition:
  // strictly future, equal duration, optional review only, no prerequisite
  // chapter, and a substantial priority gap supported by QCM evidence.
  const replaceable = sessions.filter(session => {
    const state = stateById.get(session.id)!;
    return session.type === "review" && !!session.chapterId && titles.has(session.chapterId)
      && !prerequisites.has(session.chapterId) && !dueIds.has(session.chapterId)
      && session.priority <= 50 && session.durationMinutes === 20
      && state.status === "pending" && state.actualDurationMinutes === undefined && !state.completedAt
      && state.scheduledDate === session.date && state.originalDate === session.date
      && session.date > today && session.date <= currentEnd && session.date >= approved.startDate
      && session.date < approved.targetExamDate
      && current.filter(row=>row.scheduledDate===session.date).reduce((sum,row)=>sum+reserved(row),0)
         <= (dayAvailability.get(new Date(dateMs(session.date)).getUTCDay()) ?? 0);
  }).sort((a,b)=>a.priority-b.priority || a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const chapter of due) {
    if (suggestions.length >= 3) break;
    if (alreadyScheduled.has(chapter.chapterId)) continue;
    const slot = weeklyFree >= 20 ? slots.find(item=>item.free>=20) : undefined;
    const base = {chapterId:chapter.chapterId,title:titles.get(chapter.chapterId)!,minutes:20,
      accuracyPercent:chapter.accuracyPercent,validAttempts:chapter.validAttemptCount,confidence:chapter.confidence,
      reason:chapter.explanation};
    if (slot) {
      slot.free-=20; weeklyFree-=20;
      suggestions.push({...base,date:slot.date});
      continue;
    }
    if (currentReservedMinutes > weeklyBudget || chapter.status === "mastered" || chapter.accuracyPercent >= 80) continue;
    const replacement = replaceable.find(session=>!replaced.has(session.id)
      && Math.min(100,chapter.priorityScore) >= session.priority + 20);
    if (!replacement) continue;
    replaced.add(replacement.id);
    suggestions.push({...base,date:replacement.date,replaces:{sessionId:replacement.id,chapterId:replacement.chapterId!,
      title:replacement.title,date:replacement.date,minutes:replacement.durationMinutes,
      reason:"Révision future de priorité moindre, sans besoin de révision prioritaire identifié dans les résultats QCM disponibles. Même durée, sans toucher aux apprentissages ni aux séances déjà renseignées."}});
  }
  return {
    previousStart, previousEnd, currentStart,currentEnd,
    plannedSessions:previous.length, completedSessions:completed.length,
    missedSessions:previous.filter(state=>state.status==="missed").length,
    skippedSessions:previous.filter(state=>state.status==="skipped").length,
    unreportedSessions:previous.filter(state=>state.status==="pending").length,
    actualMinutes:completed.reduce((sum,state)=>sum+(state.actualDurationMinutes ?? 0),0),
    completedWithoutDuration:completed.filter(state=>state.actualDurationMinutes === undefined).length,
    validAnswers:validAnswers.length, accuracy:validAnswers.length ? Math.round(correct/validAnswers.length*100):null,
    weeklyBudget,currentReservedMinutes, dueChapters:due.length,
    alreadyScheduledCount:due.filter(chapter=>alreadyScheduled.has(chapter.chapterId)).length,
    suggestions
  };
}
