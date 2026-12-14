import { describe, expect, it } from "vitest";
import { buildDiagnosticBlueprint } from "./diagnostic-blueprint";
import type { TrackPedagogicalCatalog } from "./catalog";

const catalog: TrackPedagogicalCatalog = {
  track: "external-classic",
  version: "test-1",
  verifiedAt: "2026-12-01",
  sources: [],
  domains: [{
    id: "math",
    track: "external-classic",
    officialLabel: "Mathématiques",
    officialReference: "Découpage pédagogique de test",
    scope: "official-program",
    pedagogicalNote: "Fixture de test",
    requiresExpertValidation: false,
    sourceIds: [],
    chapters: [{
      id: "MATH-01",
      title: "Nombres",
      learningObjectives: ["Comparer des nombres", "Ordonner des nombres"],
      learningObjectiveIds: ["MATH-01-OBJ-01", "MATH-01-OBJ-02"],
      estimatedMinutes: 45,
      importance: 3,
      prerequisiteIds: []
    }]
  }]
};

describe("buildDiagnosticBlueprint", () => {
  it("does not treat repeated questions on one objective as coverage of another", () => {
    const result = buildDiagnosticBlueprint(catalog, {
      "MATH-01-OBJ-01": 5
    });
    expect(result.ready).toBe(false);
    expect(result.coveragePercent).toBe(50);
    expect(result.blockingObjectiveIds).toEqual(["MATH-01-OBJ-02"]);
    expect(result.domains[0].chapters[0].ready).toBe(false);
  });

  it("marks the blueprint ready only when every objective has published coverage", () => {
    const result = buildDiagnosticBlueprint(catalog, {
      "MATH-01-OBJ-01": 1,
      "MATH-01-OBJ-02": 2
    });
    expect(result.ready).toBe(true);
    expect(result.readyObjectives).toBe(2);
    expect(result.coveragePercent).toBe(100);
  });

  it("rejects unknown objective IDs and invalid counts", () => {
    expect(() => buildDiagnosticBlueprint(catalog, { UNKNOWN: 1 })).toThrow(/unknown learning objective/i);
    expect(() => buildDiagnosticBlueprint(catalog, { "MATH-01-OBJ-01": -1 })).toThrow(/non-negative safe integers/i);
    expect(() => buildDiagnosticBlueprint(catalog, {}, 0)).toThrow(/minimumQuestionsPerObjective/i);
  });

  it("rejects empty objectives and catalog track mismatches", () => {
    const emptyObjectives = structuredClone(catalog);
    emptyObjectives.domains[0].chapters[0].learningObjectives = [];
    emptyObjectives.domains[0].chapters[0].learningObjectiveIds = [];
    expect(() => buildDiagnosticBlueprint(emptyObjectives, {})).toThrow(/inconsistent or empty/i);
    const wrongTrack = structuredClone(catalog);
    wrongTrack.domains[0].track = "external-spv";
    expect(() => buildDiagnosticBlueprint(wrongTrack, {})).toThrow(/different track/i);
  });

  it("rejects inconsistent or duplicate objective metadata", () => {
    const inconsistent = structuredClone(catalog);
    inconsistent.domains[0].chapters[0].learningObjectiveIds.pop();
    expect(() => buildDiagnosticBlueprint(inconsistent, {})).toThrow(/inconsistent/i);
    const duplicate = structuredClone(catalog);
    duplicate.domains[0].chapters[0].learningObjectiveIds[1] = "MATH-01-OBJ-01";
    expect(() => buildDiagnosticBlueprint(duplicate, {})).toThrow(/unique/i);
  });
});
