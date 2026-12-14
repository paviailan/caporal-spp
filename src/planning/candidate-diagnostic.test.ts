import { describe, expect, it } from "vitest";
import {
  buildCandidateDiagnosticBlueprint,
  summarizeCandidateDiagnostic,
  validateCandidateDiagnosticResponses
} from "./candidate-diagnostic";

describe("candidate initial self-assessment diagnostic", () => {
  it.each(["external-classic", "external-spv"] as const)("builds a track-specific blueprint for %s", track => {
    const blueprint = buildCandidateDiagnosticBlueprint(track);
    expect(blueprint.track).toBe(track);
    expect(blueprint.totalChapters).toBeGreaterThan(10);
    expect(new Set(blueprint.domains.flatMap(domain => domain.chapters.map(chapter => chapter.id))).size).toBe(blueprint.totalChapters);
  });
  it("does not mix classic and SPV chapters", () => {
    const classic = buildCandidateDiagnosticBlueprint("external-classic");
    const spv = buildCandidateDiagnosticBlueprint("external-spv");
    const classicIds = new Set(classic.domains.flatMap(domain => domain.chapters.map(chapter => chapter.id)));
    expect(classic.domains.some(domain => domain.id === "math-arithmetic")).toBe(true);
    expect(spv.domains.some(domain => domain.id === "math-arithmetic")).toBe(false);
    expect(classic.domains.some(domain => domain.id === "spv-fire")).toBe(false);
    expect(spv.domains.some(domain => domain.id === "spv-fire")).toBe(true);
  });
  it("requires each chapter exactly once before completion", () => {
    const blueprint = buildCandidateDiagnosticBlueprint("external-classic");
    const complete = blueprint.domains.flatMap(domain => domain.chapters.map(chapter => ({ chapterId: chapter.id, level: "developing" as const })));
    expect(validateCandidateDiagnosticResponses(blueprint, complete, true)).toHaveLength(blueprint.totalChapters);
    expect(() => validateCandidateDiagnosticResponses(blueprint, complete.slice(1), true)).toThrow(/Every chapter/);
    expect(() => validateCandidateDiagnosticResponses(blueprint, [...complete, complete[0]], false)).toThrow(/duplicate/);
  });
  it("rejects unknown chapters, invalid levels and forged fields", () => {
    const blueprint = buildCandidateDiagnosticBlueprint("external-spv");
    expect(() => validateCandidateDiagnosticResponses(blueprint, [{ chapterId: "MATH-01", level: "comfortable" }], false)).toThrow(/unknown chapter/);
    expect(() => validateCandidateDiagnosticResponses(blueprint, [{ chapterId: blueprint.domains[0].chapters[0].id, level: "expert" }], false)).toThrow(/invalid level/);
    expect(() => validateCandidateDiagnosticResponses(blueprint, [{ chapterId: blueprint.domains[0].chapters[0].id, level: "beginner", candidateId: "victim" }], false)).toThrow(/unsupported fields/);
  });
  it("ranks self-reported focus areas by pedagogical importance without calling them objective mastery", () => {
    const blueprint = buildCandidateDiagnosticBlueprint("external-classic");
    const responses = blueprint.domains.flatMap(domain => domain.chapters.map(chapter => ({
      chapterId: chapter.id, level: chapter.importance >= 4 ? "beginner" as const : "comfortable" as const
    })));
    const summary = summarizeCandidateDiagnostic(blueprint, responses);
    expect(summary.answered).toBe(blueprint.totalChapters);
    expect(summary.byLevel.beginner).toBeGreaterThan(0);
    expect(summary.focusChapterIds[0]).toBeTruthy();
    expect(summary.disclaimer).toContain("Auto-positionnement déclaratif");
  });
});
