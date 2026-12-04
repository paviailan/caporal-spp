import { describe, expect, it } from "vitest";
import {
  assertTrackCatalogIntegrity,
  getProgramChapters,
  getTrackPedagogicalCatalog
} from "./catalog";
import { generateInitialProgram } from "./program";

describe("pedagogical track catalogues", () => {
  it("provides complete, structurally valid catalogues for both external tracks", () => {
    for (const track of ["external-classic", "external-spv"] as const) {
      const catalog = getTrackPedagogicalCatalog(track);
      expect(catalog.track).toBe(track);
      expect(catalog.version).toBe("2026-12-04.1");
      expect(catalog.domains.length).toBeGreaterThan(1);
      expect(catalog.domains.every((domain) => domain.track === track)).toBe(true);
      expect(() => assertTrackCatalogIntegrity(catalog)).not.toThrow();
    }
  });

  it("keeps the classic mathematics syllabus to the three official headings", () => {
    const catalog = getTrackPedagogicalCatalog("external-classic");
    const maths = catalog.domains.filter((domain) => domain.id.startsWith("math-"));
    expect(maths.map((domain) => domain.officialLabel)).toEqual([
      "Arithmétique", "Géométrie", "Notions associées"
    ]);
    expect(maths.every((domain) => domain.scope === "official-program")).toBe(true);
    expect(maths.flatMap((domain) => domain.chapters)).toHaveLength(14);
  });

  it("keeps the SPV syllabus to its five official headings", () => {
    const catalog = getTrackPedagogicalCatalog("external-spv");
    const spvDomains = catalog.domains.filter((domain) => domain.id.startsWith("spv-"));
    expect(spvDomains.map((domain) => domain.officialLabel)).toEqual([
      "Lutte contre les incendies",
      "Secours d'urgence aux personnes",
      "Protection des personnes et des biens, opérations diverses",
      "Techniques opérationnelles",
      "Culture administrative"
    ]);
    expect(spvDomains.every((domain) => domain.scope === "official-program")).toBe(true);
  });

  it("keeps culture administrative as one official heading with three listed themes", () => {
    const catalog = getTrackPedagogicalCatalog("external-spv");
    const admin = catalog.domains.find((domain) => domain.id === "spv-admin");
    expect(admin?.officialLabel).toBe("Culture administrative");
    expect(admin?.chapters.map((item) => item.title)).toEqual([
      "Institutions politiques et administratives de la France",
      "Services d'incendie et de secours",
      "Bases du droit de la fonction publique"
    ]);
    expect(admin?.chapters).toHaveLength(3);
  });

  it("labels text-document chapters as pedagogical skills, not an official chapter list", () => {
    for (const track of ["external-classic", "external-spv"] as const) {
      const domain = getTrackPedagogicalCatalog(track).domains.find((item) => item.id === "text-document");
      expect(domain?.scope).toBe("exam-skill-derived");
      expect(domain?.pedagogicalNote).toContain("ne publie pas une liste de chapitres");
      expect(domain?.chapters.length).toBe(5);
    }
  });

  it("keeps internal SPV group codes distinct from official domain labels", () => {
    const catalog = getTrackPedagogicalCatalog("external-spv");
    const codes = new Set(catalog.domains.flatMap((domain) =>
      domain.chapters.map((item) => item.pedagogicalCode).filter(Boolean)
    ));
    expect([...codes].sort()).toEqual(["ADM", "DIV", "INC", "SAP", "TOP"]);
    expect(catalog.domains.find((domain) => domain.id === "spv-admin")?.officialLabel).toBe("Culture administrative");
  });

  it("assigns stable IDs to every learning objective", () => {
    for (const track of ["external-classic", "external-spv"] as const) {
      const catalog = getTrackPedagogicalCatalog(track);
      for (const domain of catalog.domains) for (const chapter of domain.chapters) {
        expect(chapter.learningObjectiveIds).toHaveLength(chapter.learningObjectives.length);
        expect(chapter.learningObjectiveIds).toEqual(chapter.learningObjectives.map((_, index) => `${chapter.id}-OBJ-${String(index + 1).padStart(2, "0")}`));
      }
    }
  });

  it("adapts each catalogue to the planner without mixing tracks", () => {
    const classic = getProgramChapters("external-classic");
    const spv = getProgramChapters("external-spv");
    expect(classic.length).toBeGreaterThan(10);
    expect(spv.length).toBeGreaterThan(30);
    expect(classic.every((item) => item.track === "external-classic")).toBe(true);
    expect(spv.every((item) => item.track === "external-spv")).toBe(true);
    expect(classic.some((item) => item.id.startsWith("SPV-"))).toBe(false);
    expect(spv.some((item) => item.id.startsWith("MATH-"))).toBe(false);
  });

  it("returns defensive copies so UI edits cannot mutate the canonical catalogue", () => {
    const first = getTrackPedagogicalCatalog("external-spv");
    first.domains[0].chapters[0].learningObjectives[0] = "changed";
    first.sources[0].url = "https://example.invalid";
    const second = getTrackPedagogicalCatalog("external-spv");
    expect(second.domains[0].chapters[0].learningObjectives[0]).not.toBe("changed");
    expect(second.domains[0].chapters[0].learningObjectiveIds[0]).toBe("TEXT-01-OBJ-01");
    expect(second.sources[0].url).toContain("legifrance.gouv.fr");
  });

  it("rejects cross-track domains and missing source references", () => {
    const catalog = getTrackPedagogicalCatalog("external-spv");
    catalog.domains[0].track = "external-classic";
    expect(() => assertTrackCatalogIntegrity(catalog)).toThrow(/another track/);

    const other = getTrackPedagogicalCatalog("external-classic");
    other.domains[0].sourceIds = ["missing-source"];
    expect(() => assertTrackCatalogIntegrity(other)).toThrow(/unknown source/);
  });

  it("rejects circular prerequisite chains before the planner receives them", () => {
    const catalog = getTrackPedagogicalCatalog("external-classic");
    catalog.domains[1].chapters[0].prerequisiteIds = ["MATH-02"];
    expect(() => assertTrackCatalogIntegrity(catalog)).toThrow(/prerequisite cycle/);
  });

  it("generates an initial programme from each complete track catalogue", () => {
    for (const track of ["external-classic", "external-spv"] as const) {
      const chapters = getProgramChapters(track);
      const program = generateInitialProgram({
        track,
        startDate: "2026-12-07",
        examDate: "2027-03-31",
        planVersion: 1,
        availability: [
          { weekday: 1, minutes: 180 },
          { weekday: 3, minutes: 180 },
          { weekday: 6, minutes: 180 }
        ],
        chapters
      });
      const scheduledChapterIds = new Set(program.weeks.flatMap((week) => week.sessions)
        .filter((session) => session.chapterId && session.type !== "review")
        .map((session) => session.chapterId));
      expect(program.track).toBe(track);
      expect(program.unscheduledChapterIds).toEqual([]);
      expect(program.totalPlannedMinutes).toBeGreaterThan(0);
      expect(scheduledChapterIds.size).toBe(chapters.length);
      expect(program.weeks.every((week) => week.plannedMinutes <= week.availableMinutes)).toBe(true);
    }
  });

  it("rejects unknown prerequisites and duplicate chapter identifiers", () => {
    const catalog = getTrackPedagogicalCatalog("external-classic");
    catalog.domains[1].chapters[0].prerequisiteIds = ["missing"];
    expect(() => assertTrackCatalogIntegrity(catalog)).toThrow(/unknown prerequisite/);

    const duplicate = getTrackPedagogicalCatalog("external-classic");
    duplicate.domains[1].chapters[1].id = duplicate.domains[1].chapters[0].id;
    expect(() => assertTrackCatalogIntegrity(duplicate)).toThrow(/chapter IDs must be unique/);
  });

  it("rejects a derived domain that could be mistaken for an official chapter list", () => {
    const catalog = getTrackPedagogicalCatalog("external-classic");
    catalog.domains[0].pedagogicalNote = "Chapitres officiels.";
    expect(() => assertTrackCatalogIntegrity(catalog)).toThrow(/must explain that its chapters are pedagogical/);
  });
});
