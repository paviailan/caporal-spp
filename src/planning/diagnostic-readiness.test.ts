import { describe, expect, it } from "vitest";
import { getTrackPedagogicalCatalog } from "./catalog";
import { buildDiagnosticReadiness } from "./diagnostic-readiness";

describe("buildDiagnosticReadiness", () => {
  it("blocks a diagnostic when any catalog chapter lacks the minimum published bank", () => {
    const catalog = getTrackPedagogicalCatalog("external-classic");
    const result = buildDiagnosticReadiness(catalog, { "MATH-01": 2, "MATH-02": 1 });
    expect(result.ready).toBe(false);
    expect(result.blockingChapterIds).toContain("MATH-02");
    expect(result.blockingChapterIds).toContain("MATH-03");
    expect(result.totalChapters).toBe(catalog.domains.reduce((sum, domain) => sum + domain.chapters.length, 0));
    expect(result.domains.find(domain => domain.domainId === "math-arithmetic")?.readyChapters).toBe(1);
  });

  it("marks the catalog ready only when every chapter meets the distinct published-question threshold", () => {
    const catalog = getTrackPedagogicalCatalog("external-spv");
    const counts = Object.fromEntries(catalog.domains.flatMap(domain =>
      domain.chapters.map(chapter => [chapter.id, 2] as const)
    ));
    const result = buildDiagnosticReadiness(catalog, counts);
    expect(result.ready).toBe(true);
    expect(result.coveragePercent).toBe(100);
    expect(result.totalPublishedQuestions).toBe(result.totalChapters * 2);
    expect(result.blockingChapterIds).toEqual([]);
  });

  it("rejects unknown chapters, invalid counts and invalid thresholds", () => {
    const catalog = getTrackPedagogicalCatalog("external-classic");
    expect(() => buildDiagnosticReadiness(catalog, { UNKNOWN: 2 })).toThrow(/unknown catalog chapter/);
    expect(() => buildDiagnosticReadiness(catalog, { "MATH-01": -1 })).toThrow(/non-negative/);
    expect(() => buildDiagnosticReadiness(catalog, {}, 0)).toThrow(/minimumQuestionsPerChapter/);
  });
});
