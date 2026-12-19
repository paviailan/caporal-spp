import { getTrackPedagogicalCatalog, type PedagogicalDomain } from "./catalog";
import type { ExamTrack } from "./types";

export type SelfAssessmentLevel = "not-started" | "beginner" | "developing" | "comfortable";
export interface CandidateDiagnosticResponse {
  chapterId: string;
  level: SelfAssessmentLevel;
}
export interface CandidateDiagnosticBlueprintDomain {
  id: string;
  label: string;
  scope: PedagogicalDomain["scope"];
  note: string;
  chapters: {
    id: string;
    title: string;
    objectives: string[];
    importance: number;
    estimatedMinutes: number;
  }[];
}
export interface CandidateDiagnosticBlueprint {
  track: ExamTrack;
  catalogVersion: string;
  verifiedAt: string;
  domains: CandidateDiagnosticBlueprintDomain[];
  totalChapters: number;
}
export interface CandidateDiagnosticSummary {
  total: number;
  answered: number;
  byLevel: Record<SelfAssessmentLevel, number>;
  focusChapterIds: string[];
  completionPercent: number;
  disclaimer: string;
}

const LEVELS: SelfAssessmentLevel[] = ["not-started", "beginner", "developing", "comfortable"];

export function buildCandidateDiagnosticBlueprint(track: ExamTrack): CandidateDiagnosticBlueprint {
  const catalog = getTrackPedagogicalCatalog(track);
  const domains = catalog.domains.map(domain => ({
    id: domain.id,
    label: domain.officialLabel,
    scope: domain.scope,
    note: domain.pedagogicalNote,
    chapters: domain.chapters.map(chapter => ({
      id: chapter.id,
      title: chapter.title,
      objectives: [...chapter.learningObjectives],
      importance: chapter.importance,
      estimatedMinutes: chapter.estimatedMinutes
    }))
  }));
  return {
    track,
    catalogVersion: catalog.version,
    verifiedAt: catalog.verifiedAt,
    domains,
    totalChapters: domains.reduce((sum, domain) => sum + domain.chapters.length, 0)
  };
}

export function validateCandidateDiagnosticResponses(
  blueprint: CandidateDiagnosticBlueprint,
  input: unknown,
  requireComplete: boolean
): CandidateDiagnosticResponse[] {
  if (!Array.isArray(input)) throw new Error("responses must be an array");
  const chapterIds = new Set(blueprint.domains.flatMap(domain => domain.chapters.map(chapter => chapter.id)));
  const seen = new Set<string>();
  const responses = input.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(`response ${index + 1} must be an object`);
    }
    const record = item as Record<string, unknown>;
    if (Object.keys(record).some(key => key !== "chapterId" && key !== "level")) {
      throw new Error(`response ${index + 1} contains unsupported fields`);
    }
    if (typeof record.chapterId !== "string" || !chapterIds.has(record.chapterId)) {
      throw new Error(`response ${index + 1} references an unknown chapter`);
    }
    if (seen.has(record.chapterId)) throw new Error(`chapter ${record.chapterId} has duplicate responses`);
    if (typeof record.level !== "string" || !LEVELS.includes(record.level as SelfAssessmentLevel)) {
      throw new Error(`response for ${record.chapterId} has an invalid level`);
    }
    seen.add(record.chapterId);
    return { chapterId: record.chapterId, level: record.level as SelfAssessmentLevel };
  });
  if (requireComplete && seen.size !== chapterIds.size) {
    throw new Error("Every chapter must be assessed before completing the diagnostic");
  }
  return responses;
}

export function summarizeCandidateDiagnostic(
  blueprint: CandidateDiagnosticBlueprint,
  responses: CandidateDiagnosticResponse[]
): CandidateDiagnosticSummary {
  const byLevel: Record<SelfAssessmentLevel, number> = {
    "not-started": 0, beginner: 0, developing: 0, comfortable: 0
  };
  for (const response of responses) byLevel[response.level] += 1;
  const total = blueprint.totalChapters;
  const focusChapterIds = responses
    .filter(response => response.level === "not-started" || response.level === "beginner")
    .map(response => response.chapterId)
    .sort((a, b) => {
      const chapterA = blueprint.domains.flatMap(domain => domain.chapters).find(chapter => chapter.id === a);
      const chapterB = blueprint.domains.flatMap(domain => domain.chapters).find(chapter => chapter.id === b);
      return (chapterB?.importance ?? 0) - (chapterA?.importance ?? 0) || a.localeCompare(b);
    });
  return {
    total,
    answered: responses.length,
    byLevel,
    focusChapterIds,
    completionPercent: total === 0 ? 0 : Math.round(responses.length / total * 100),
    disclaimer: "Auto-positionnement déclaratif : ce résultat décrit ton ressenti, pas un niveau objectivement mesuré ni une validation des acquis. Les QCM publiés et les entraînements permettront de le confronter à des réponses réelles."
  };
}
