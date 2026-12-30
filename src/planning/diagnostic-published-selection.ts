import { getTrackPedagogicalCatalog } from "./catalog";
import { buildDiagnosticQuestionSet, type DiagnosticQuestionCandidate } from "./diagnostic-session";
import { buildDiagnosticReadiness } from "./diagnostic-readiness";
import { buildDiagnosticBlueprint } from "./diagnostic-blueprint";
import type { ExamTrack } from "./types";

/** Gate on the actual frozen question set, not just a previous coverage request. */
export function selectPublishedDiagnosticQuestions(track: ExamTrack, candidates: DiagnosticQuestionCandidate[]): DiagnosticQuestionCandidate[] | null {
  const catalog = getTrackPedagogicalCatalog(track);
  const known = new Map(catalog.domains.flatMap(domain => domain.chapters.flatMap(chapter =>
    chapter.learningObjectiveIds.map(id => [id, chapter.id] as const))));
  const eligible = candidates.filter(q => q.track === track && known.get(q.objectiveId) === q.chapterId);
  const deliveries = buildDiagnosticQuestionSet(track, eligible, 100);
  const chapterCounts: Record<string, number> = {};
  const objectiveCounts: Record<string, number> = {};
  for (const q of deliveries) {
    chapterCounts[q.chapterId] = (chapterCounts[q.chapterId] ?? 0) + 1;
    objectiveCounts[q.objectiveId] = (objectiveCounts[q.objectiveId] ?? 0) + 1;
  }
  if (!buildDiagnosticReadiness(catalog, chapterCounts).ready || !buildDiagnosticBlueprint(catalog, objectiveCounts).ready) return null;
  const byId = new Map(eligible.map(q => [q.id, q]));
  return deliveries.map(q => byId.get(q.questionId)!);
}
