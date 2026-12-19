import type { TrackPedagogicalCatalog } from "./catalog";

export interface DiagnosticChapterCoverage {
  chapterId: string;
  title: string;
  domainId: string;
  publishedQuestionCount: number;
  requiredQuestionCount: number;
  ready: boolean;
  missingQuestionCount: number;
}
export interface DiagnosticDomainCoverage {
  domainId: string;
  label: string;
  totalChapters: number;
  readyChapters: number;
  chapters: DiagnosticChapterCoverage[];
}
export interface DiagnosticReadiness {
  track: TrackPedagogicalCatalog["track"];
  catalogVersion: string;
  minimumQuestionsPerChapter: number;
  totalChapters: number;
  readyChapters: number;
  totalPublishedQuestions: number;
  coveragePercent: number;
  ready: boolean;
  domains: DiagnosticDomainCoverage[];
  blockingChapterIds: string[];
  notice: string;
}

/**
 * A diagnostic needs at least two distinct published questions per catalog chapter.
 * This is a conservative product gate, not an official exam rule or a psychometric norm.
 */
export function buildDiagnosticReadiness(
  catalog: TrackPedagogicalCatalog,
  publishedQuestionCounts: Readonly<Record<string, number>>,
  minimumQuestionsPerChapter = 2
): DiagnosticReadiness {
  if (!catalog || !Array.isArray(catalog.domains) || !catalog.domains.length) {
    throw new Error("A complete pedagogical catalog is required");
  }
  if (!Number.isInteger(minimumQuestionsPerChapter) || minimumQuestionsPerChapter < 1 || minimumQuestionsPerChapter > 10) {
    throw new Error("minimumQuestionsPerChapter must be an integer from 1 to 10");
  }
  if (!publishedQuestionCounts || typeof publishedQuestionCounts !== "object" || Array.isArray(publishedQuestionCounts)) {
    throw new Error("publishedQuestionCounts must be an object");
  }
  const knownChapterIds = new Set(catalog.domains.flatMap(domain => domain.chapters.map(chapter => chapter.id)));
  for (const [chapterId, count] of Object.entries(publishedQuestionCounts)) {
    if (!knownChapterIds.has(chapterId)) throw new Error("Question coverage references an unknown catalog chapter: " + chapterId);
    if (!Number.isSafeInteger(count) || count < 0) throw new Error("Published question counts must be non-negative safe integers");
  }

  const domains = catalog.domains.map(domain => {
    const chapters = domain.chapters.map(chapter => {
      const publishedQuestionCount = publishedQuestionCounts[chapter.id] ?? 0;
      const missingQuestionCount = Math.max(0, minimumQuestionsPerChapter - publishedQuestionCount);
      return {
        chapterId: chapter.id,
        title: chapter.title,
        domainId: domain.id,
        publishedQuestionCount,
        requiredQuestionCount: minimumQuestionsPerChapter,
        ready: missingQuestionCount === 0,
        missingQuestionCount
      };
    });
    return {
      domainId: domain.id,
      label: domain.officialLabel,
      totalChapters: chapters.length,
      readyChapters: chapters.filter(chapter => chapter.ready).length,
      chapters
    };
  });
  const chapters = domains.flatMap(domain => domain.chapters);
  const readyChapters = chapters.filter(chapter => chapter.ready).length;
  const totalPublishedQuestions = chapters.reduce((sum, chapter) => sum + chapter.publishedQuestionCount, 0);
  const blockingChapterIds = chapters.filter(chapter => !chapter.ready).map(chapter => chapter.chapterId);
  return {
    track: catalog.track,
    catalogVersion: catalog.version,
    minimumQuestionsPerChapter,
    totalChapters: chapters.length,
    readyChapters,
    totalPublishedQuestions,
    coveragePercent: chapters.length ? Math.round(readyChapters / chapters.length * 100) : 0,
    ready: blockingChapterIds.length === 0,
    domains,
    blockingChapterIds,
    notice: "Seuil interne provisoire : deux questions publiées distinctes par chapitre. Ce seuil ne constitue pas une règle officielle ni une validation psychométrique."
  };
}
