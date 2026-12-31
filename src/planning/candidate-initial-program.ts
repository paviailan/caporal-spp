import type { CandidatePreparation } from "./candidate-account";
import type { CandidateDiagnosticRecord } from "./candidate-diagnostic-service";
import type { CandidateDiagnosticResponse } from "./candidate-diagnostic";
import { buildCandidateDiagnosticBlueprint, validateCandidateDiagnosticResponses } from "./candidate-diagnostic";
import { getProgramChapters, getTrackPedagogicalCatalog } from "./catalog";
import type { DiagnosticResult } from "./diagnostic-session";
import { createOfficialMockExamPolicy } from "./official-exam-policy";
import { generateInitialProgram, type InitialProgram } from "./program";
import { createCandidateOralPreparationPolicy } from "./oral-practice";

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}
function weeksBetween(startDate: string, examDate: string): number {
  return Math.ceil((Date.parse(`${examDate}T00:00:00.000Z`) - Date.parse(`${startDate}T00:00:00.000Z`)) / 604_800_000);
}

export interface ObjectiveDiagnosticEvidence {
  id: string;
  candidateId: string;
  preparationId: string;
  track: CandidatePreparation["track"];
  catalogVersion: string;
  result: DiagnosticResult;
}

function measuredPriorities(preparation: CandidatePreparation, evidence: ObjectiveDiagnosticEvidence) {
  const catalog = getTrackPedagogicalCatalog(preparation.track);
  if (!evidence.id || evidence.candidateId !== preparation.candidateId || evidence.preparationId !== preparation.id
    || evidence.track !== preparation.track || evidence.catalogVersion !== catalog.version
    || evidence.result?.track !== preparation.track) throw new Error("Objective diagnostic must belong to this candidate preparation and catalogue");
  const expected = new Map(catalog.domains.flatMap(domain => domain.chapters.flatMap(chapter =>
    chapter.learningObjectiveIds.map(objective => [objective, chapter.id] as const))));
  const seen = new Set<string>();
  const byChapter = new Map<string, { answered: number; correct: number }>();
  const result = evidence.result;
  if (!Array.isArray(result.objectives) || !Number.isInteger(result.totalQuestions) || result.totalQuestions < 1
    || result.totalQuestions > 100 || result.answeredQuestions !== result.totalQuestions) throw new Error("Objective diagnostic is incomplete");
  let answered = 0, correct = 0;
  for (const item of result.objectives) {
    if (!item || seen.has(item.objectiveId) || expected.get(item.objectiveId) !== item.chapterId
      || !Number.isInteger(item.answeredCount) || item.answeredCount < 1 || item.answeredCount !== item.questionCount
      || !Number.isInteger(item.correctCount) || item.correctCount < 0 || item.correctCount > item.answeredCount) {
      throw new Error("Objective diagnostic result is invalid");
    }
    seen.add(item.objectiveId);
    const totals = byChapter.get(item.chapterId) ?? { answered: 0, correct: 0 };
    totals.answered += item.answeredCount;
    totals.correct += item.correctCount;
    byChapter.set(item.chapterId, totals);
    answered += item.answeredCount; correct += item.correctCount;
  }
  if (seen.size !== expected.size || answered !== result.totalQuestions || correct !== result.correctAnswers) {
    throw new Error("Objective diagnostic result coverage is incomplete");
  }
  return [...byChapter.entries()].filter(([, counts]) => counts.answered >= 2).map(([chapterId, counts]) => ({
    chapterId, accuracyPercent: Math.round(counts.correct / counts.answered * 100)
  }));
}

/**
 * Builds a deterministic draft from the candidate's active preparation and
 * completed self-positioning. Self-reported levels influence ordering only;
 * they are never converted into objective ChapterAssessment records.
 */
export function buildCandidateInitialProgram(input: {
  preparation: CandidatePreparation;
  diagnostic: CandidateDiagnosticRecord;
  responses: CandidateDiagnosticResponse[];
  startDate: string;
  planVersion: number;
  objectiveEvidence?: ObjectiveDiagnosticEvidence | null;
}): { program: InitialProgram; catalogVersion: string; positioningBasis: "self-reported" | "mixed"; mockExamPolicyIncluded: boolean } {
  const { preparation, diagnostic, startDate, planVersion } = input;
  if (!preparation || preparation.status !== "active") throw new Error("An active candidate preparation is required");
  if (!preparation.targetExamDate) throw new Error("A target exam date is required before generating a dated programme");
  if (!validDate(startDate)) throw new Error("startDate must be a real YYYY-MM-DD date");
  if (!validDate(preparation.targetExamDate) || preparation.targetExamDate <= startDate) {
    throw new Error("The target exam date must be after the programme start date");
  }
  if (!diagnostic || diagnostic.status !== "completed") throw new Error("A completed candidate self-assessment is required");
  if (diagnostic.candidateId !== preparation.candidateId
    || diagnostic.preparationId !== preparation.id
    || diagnostic.track !== preparation.track) {
    throw new Error("The diagnostic must belong to this candidate preparation and exam track");
  }
  const blueprint = buildCandidateDiagnosticBlueprint(preparation.track);
  if (diagnostic.catalogVersion !== blueprint.catalogVersion) {
    throw new Error("The diagnostic catalogue version must be refreshed before programme generation");
  }
  const responses = validateCandidateDiagnosticResponses(blueprint, input.responses, true);
  const objectivePriorities = input.objectiveEvidence ? measuredPriorities(preparation, input.objectiveEvidence) : [];
  const horizonWeeks = weeksBetween(startDate, preparation.targetExamDate);
  const mockExam = horizonWeeks >= 4
    ? createOfficialMockExamPolicy(preparation.track, { firstWeekNumber: 4, cadenceWeeks: 4 })
    : null;
  const program = generateInitialProgram({
    track: preparation.track,
    startDate,
    examDate: preparation.targetExamDate,
    planVersion,
    availability: preparation.weeklyAvailability,
    weeklyTargetMinutes: preparation.weeklyTargetMinutes,
    chapters: getProgramChapters(preparation.track),
    selfAssessment: responses,
    objectivePriorities,
    oralPreparationPolicy: createCandidateOralPreparationPolicy(preparation.track, startDate, preparation.targetExamDate),
    ...(mockExam ? { mockExamPolicy: mockExam.policy } : {})
  });
  const positioningBasis = objectivePriorities.length > 0 ? "mixed" : "self-reported";
  program.positioning = { basis: positioningBasis, ...(positioningBasis === "mixed" ? { objectiveDiagnosticSessionId: input.objectiveEvidence!.id } : {}) };
  return {
    program,
    catalogVersion: blueprint.catalogVersion,
    positioningBasis,
    mockExamPolicyIncluded: mockExam !== null
  };
}
