import { describe, expect, it } from "vitest";
import { createOfficialMockExamPolicy, OFFICIAL_MOCK_EXAM_POLICIES } from "./official-exam-policy";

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
    for (const record of Object.values(OFFICIAL_MOCK_EXAM_POLICIES)) {
      expect(record.verificationStatus).toBe("verified");
      expect(record.verifiedAt).toBe("2026-12-04");
      expect(record.version).toBe("2026-12-04.1");
      expect(record.sources.every((source) => source.url.startsWith("https://www.legifrance.gouv.fr/"))).toBe(true);
      expect(record.parts.every((part) => part.sourceIds.length > 0)).toBe(true);
    }
  });

  it("rejects invalid scheduling settings", () => {
    expect(() => createOfficialMockExamPolicy("external-classic", { firstWeekNumber: 0, cadenceWeeks: 2 })).toThrow(/firstWeekNumber/);
    expect(() => createOfficialMockExamPolicy("external-spv", { firstWeekNumber: 1, cadenceWeeks: 0 })).toThrow(/cadenceWeeks/);
  });
});
