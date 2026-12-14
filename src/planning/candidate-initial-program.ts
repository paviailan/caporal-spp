import type { CandidatePreparation } from "./candidate-account";
import type { CandidateDiagnosticRecord } from "./candidate-diagnostic-service";
import type { CandidateDiagnosticResponse } from "./candidate-diagnostic";
import { buildCandidateDiagnosticBlueprint, validateCandidateDiagnosticResponses } from "./candidate-diagnostic";
import { getProgramChapters } from "./catalog";
import { createOfficialMockExamPolicy } from "./official-exam-policy";
import { generateInitialProgram, type InitialProgram } from "./program";

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}
function weeksBetween(startDate: string, examDate: string): number {
  return Math.ceil((Date.parse(`${examDate}T00:00:00.000Z`) - Date.parse(`${startDate}T00:00:00.000Z`)) / 604_800_000);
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
}): { program: InitialProgram; catalogVersion: string; positioningBasis: "self-reported"; mockExamPolicyIncluded: boolean } {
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
    ...(mockExam ? { mockExamPolicy: mockExam.policy } : {})
  });
  return {
    program,
    catalogVersion: blueprint.catalogVersion,
    positioningBasis: "self-reported",
    mockExamPolicyIncluded: mockExam !== null
  };
}
