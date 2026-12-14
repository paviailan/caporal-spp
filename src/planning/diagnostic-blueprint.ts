import type { TrackPedagogicalCatalog } from "./catalog";

export interface DiagnosticObjectiveCoverage {
  objectiveId: string;
  chapterId: string;
  title: string;
  publishedQuestionCount: number;
  requiredQuestionCount: number;
  ready: boolean;
}
export interface DiagnosticBlueprintChapter {
  chapterId: string;
  title: string;
  objectives: DiagnosticObjectiveCoverage[];
  totalPublishedQuestions: number;
  ready: boolean;
}
export interface DiagnosticBlueprintDomain {
  domainId: string;
  label: string;
  chapters: DiagnosticBlueprintChapter[];
  totalObjectives: number;
  readyObjectives: number;
}
export interface DiagnosticBlueprint {
  track: TrackPedagogicalCatalog["track"];
  catalogVersion: string;
  minimumQuestionsPerObjective: number;
  totalObjectives: number;
  readyObjectives: number;
  coveragePercent: number;
  ready: boolean;
  domains: DiagnosticBlueprintDomain[];
  blockingObjectiveIds: string[];
  notice: string;
}

/**
 * Builds a content blueprint at learning-objective level. A chapter is not
 * considered covered merely because several questions repeat the same skill.
 * This is a product quality gate, not an official exam rule or psychometric norm.
 */
export function buildDiagnosticBlueprint(
  catalog: TrackPedagogicalCatalog,
  publishedQuestionCountsByObjective: Readonly<Record<string, number>>,
  minimumQuestionsPerObjective = 1
): DiagnosticBlueprint {
  if (!catalog || !Array.isArray(catalog.domains) || catalog.domains.length === 0) {
    throw new Error("A complete pedagogical catalog is required");
  }
  if (!Number.isInteger(minimumQuestionsPerObjective)
    || minimumQuestionsPerObjective < 1 || minimumQuestionsPerObjective > 10) {
    throw new Error("minimumQuestionsPerObjective must be an integer from 1 to 10");
  }
  if (!publishedQuestionCountsByObjective
    || typeof publishedQuestionCountsByObjective !== "object"
    || Array.isArray(publishedQuestionCountsByObjective)) {
    throw new Error("publishedQuestionCountsByObjective must be an object");
  }

  if (catalog.track !== "external-classic" && catalog.track !== "external-spv") {
    throw new Error("Catalog track is unsupported");
  }
  if (typeof catalog.version !== "string" || !catalog.version.trim()) {
    throw new Error("Catalog version must be non-empty");
  }
  const knownObjectiveIds = new Set<string>();
  const knownChapterIds = new Set<string>();
  for (const domain of catalog.domains) {
    if (domain.track !== catalog.track) throw new Error("Catalog domain belongs to a different track");
    if (!Array.isArray(domain.chapters) || domain.chapters.length === 0) {
      throw new Error(`Domain ${domain.id} must contain at least one chapter`);
    }
    for (const chapter of domain.chapters) {
      if (!chapter.id.trim() || knownChapterIds.has(chapter.id)) {
        throw new Error("Chapter IDs must be unique and non-empty across the catalog");
      }
      knownChapterIds.add(chapter.id);
      if (!Array.isArray(chapter.learningObjectives) || chapter.learningObjectives.length === 0
        || !Array.isArray(chapter.learningObjectiveIds)
        || chapter.learningObjectiveIds.length !== chapter.learningObjectives.length) {
        throw new Error(`Chapter ${chapter.id} has inconsistent or empty learning objective metadata`);
      }
      for (let index = 0; index < chapter.learningObjectiveIds.length; index += 1) {
        const objectiveId = chapter.learningObjectiveIds[index];
        const objectiveTitle = chapter.learningObjectives[index];
        if (typeof objectiveTitle !== "string" || !objectiveTitle.trim()) {
          throw new Error(`Chapter ${chapter.id} contains an empty learning objective title`);
        }
        if (typeof objectiveId !== "string" || !objectiveId.trim() || knownObjectiveIds.has(objectiveId)) {
          throw new Error("Learning objective IDs must be unique and non-empty across the catalog");
        }
        knownObjectiveIds.add(objectiveId);
      }
    }
  }
  for (const [objectiveId, count] of Object.entries(publishedQuestionCountsByObjective)) {
    if (!knownObjectiveIds.has(objectiveId)) {
      throw new Error("Question coverage references an unknown learning objective: " + objectiveId);
    }
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new Error("Published question counts must be non-negative safe integers");
    }
  }

  let totalObjectives = 0;
  let readyObjectives = 0;
  const blockingObjectiveIds: string[] = [];
  const domains = catalog.domains.map(domain => {
    const chapters = domain.chapters.map(chapter => {
      const objectives = chapter.learningObjectives.map((title, index) => {
        const objectiveId = chapter.learningObjectiveIds[index];
        const publishedQuestionCount = publishedQuestionCountsByObjective[objectiveId] ?? 0;
        const ready = publishedQuestionCount >= minimumQuestionsPerObjective;
        totalObjectives += 1;
        if (ready) readyObjectives += 1;
        else blockingObjectiveIds.push(objectiveId);
        return {
          objectiveId,
          chapterId: chapter.id,
          title,
          publishedQuestionCount,
          requiredQuestionCount: minimumQuestionsPerObjective,
          ready
        };
      });
      return {
        chapterId: chapter.id,
        title: chapter.title,
        objectives,
        totalPublishedQuestions: objectives.reduce((sum, item) => sum + item.publishedQuestionCount, 0),
        ready: objectives.length > 0 && objectives.every(item => item.ready)
      };
    });
    const domainObjectives = chapters.flatMap(chapter => chapter.objectives);
    return {
      domainId: domain.id,
      label: domain.officialLabel,
      chapters,
      totalObjectives: domainObjectives.length,
      readyObjectives: domainObjectives.filter(item => item.ready).length
    };
  });

  return {
    track: catalog.track,
    catalogVersion: catalog.version,
    minimumQuestionsPerObjective,
    totalObjectives,
    readyObjectives,
    coveragePercent: totalObjectives ? Math.round(readyObjectives / totalObjectives * 100) : 0,
    ready: totalObjectives > 0 && blockingObjectiveIds.length === 0,
    domains,
    blockingObjectiveIds,
    notice: "Seuil éditorial interne : au moins une question publiée par objectif pédagogique. Ce seuil ne constitue pas une règle officielle ni une validation psychométrique."
  };
}
