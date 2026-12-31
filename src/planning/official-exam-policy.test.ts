import { describe, expect, it } from "vitest";
import { createOfficialMockExamPolicy, getOfficialMockExamPolicyRecord, getOfficialOralExamFormat } from "./official-exam-policy";
import { generateInitialProgram } from "./program";

describe("official mock exam policies", () => {
  it("provides the correct two one-hour written parts for the classic track", () => {
    const result = createOfficialMockExamPolicy("external-classic", { firstWeekNumber: 2, cadenceWeeks: 4 });
    expect(result.policy.parts).toEqual([
      { id: "text-document-qcm", title: "QCM à partir d'un texte ou dossier documentaire", durationMinutes: 60 },
      { id: "maths-qcm", title: "QCM de mathématiques", durationMinutes: 60 }
    ]);
    expect(result.policy.track).toBe("external-classic");
    expect(result.record.sources.some((source) => source.reference.includes("Article 1"))).toBe(true);
  });

  it("uses the SPV competency QCM rather than the maths QCM for the SPV track", () => {
    const result = createOfficialMockExamPolicy("external-spv", { firstWeekNumber: 1, cadenceWeeks: 3 });
    expect(result.policy.parts[1]).toEqual({
      id: "spv-competencies-qcm",
      title: "QCM sur les activités et compétences de l'équipier SPV",
      durationMinutes: 60
    });
    expect(result.record.sources.some((source) => source.reference.includes("Article 2"))).toBe(true);
    expect(result.policy.track).toBe("external-spv");
  });

  it("retains traceable source metadata and the verification date", () => {
    for (const track of ["external-classic", "external-spv"] as const) {
      const record = getOfficialMockExamPolicyRecord(track);
      expect(record.verificationStatus).toBe("verified");
      expect(record.verifiedAt).toBe("2026-12-04");
      expect(record.version).toBe("2026-12-04.1");
      expect(record.sources.every((source) => source.url.startsWith("https://www.legifrance.gouv.fr/"))).toBe(true);
      expect(record.parts.every((part) => part.sourceIds.length > 0)).toBe(true);
    }
  });

  it("feeds the verified policy into the real programme generator", () => {
    const { policy } = createOfficialMockExamPolicy("external-classic", {
      firstWeekNumber: 1,
      cadenceWeeks: 99
    });
    const program = generateInitialProgram({
      track: "external-classic",
      startDate: "2026-12-07",
      examDate: "2026-12-27",
      planVersion: 1,
      availability: [{ weekday: 1, minutes: 180 }],
      chapters: [{
        id: "MATH-01",
        track: "external-classic",
        domain: "maths",
        title: "Calculs",
        estimatedMinutes: 20,
        importance: 3
      }],
      mockExamPolicy: policy
    });
    const examParts = program.weeks.flatMap((week) => week.sessions)
      .filter((session) => session.type === "mock-exam");
    expect(examParts).toHaveLength(2);
    expect(new Set(examParts.map((part) => part.date)).size).toBe(1);
    expect(examParts.reduce((sum, part) => sum + part.durationMinutes, 0)).toBe(120);
  });

  it("returns detached policy records that cannot mutate the shared catalogue", () => {
    const first = getOfficialMockExamPolicyRecord("external-classic");
    first.parts[0].title = "modified by caller";
    first.sources[0].url = "https://example.invalid";
    const second = getOfficialMockExamPolicyRecord("external-classic");
    expect(second.parts[0].title).toBe("QCM à partir d'un texte ou dossier documentaire");
    expect(second.sources[0].url).toContain("legifrance.gouv.fr");
  });

  it("exposes the official oral duration and presentation limit for both tracks", () => {
    for (const track of ["external-classic", "external-spv"] as const) {
      const format = getOfficialOralExamFormat(track);
      expect(format.durationMinutes).toBe(15);
      expect(format.presentationMaxMinutes).toBe(5);
      expect(format.coefficient).toBe(4);
      expect(format.source.reference).toContain("Article 4");
      expect(format.purpose).toContain("motivation");
    }
  });

  it("rejects invalid scheduling settings", () => {
    expect(() => createOfficialMockExamPolicy("external-classic", { firstWeekNumber: 0, cadenceWeeks: 2 })).toThrow(/firstWeekNumber/);
    expect(() => createOfficialMockExamPolicy("external-spv", { firstWeekNumber: 1, cadenceWeeks: 0 })).toThrow(/cadenceWeeks/);
  });
});
