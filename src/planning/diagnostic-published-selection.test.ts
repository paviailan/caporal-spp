import { describe, expect, it } from "vitest";
import { getTrackPedagogicalCatalog } from "./catalog";
import { selectPublishedDiagnosticQuestions } from "./diagnostic-published-selection";
import type { DiagnosticQuestionCandidate } from "./diagnostic-session";
import type { ExamTrack } from "./types";
function bank(track: ExamTrack): DiagnosticQuestionCandidate[] {
  return getTrackPedagogicalCatalog(track).domains.flatMap(domain => domain.chapters.flatMap(chapter =>
    chapter.learningObjectiveIds.flatMap(objectiveId => [1, 2].map(n => ({
      id: track + objectiveId + n, version: 1, track, chapterId: chapter.id, objectiveId, difficulty: 1 as const,
      prompt: "Question", explanation: "Correction", correctOptionId: "a", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }]
    })))));
}
describe("published diagnostic selection", () => {
  for (const track of ["external-classic", "external-spv"] as const) {
    it("covers every objective within the cap for " + track, () => {
      const questions = bank(track);
      const selected = selectPublishedDiagnosticQuestions(track, [...questions, ...bank(track === "external-classic" ? "external-spv" : "external-classic")]);
      expect(selected).not.toBeNull();
      expect(selected!.length).toBeLessThanOrEqual(100);
      expect(new Set(selected!.map(q => q.objectiveId))).toEqual(new Set(questions.map(q => q.objectiveId)));
      expect(selected!.every(q => q.track === track)).toBe(true);
    });
  }
  it("blocks missing objectives even when a chapter has many questions", () => {
    const questions = bank("external-classic").filter(q => q.objectiveId !== "TEXT-01-OBJ-01");
    expect(selectPublishedDiagnosticQuestions("external-classic", questions)).toBeNull();
  });
  it("rejects duplicated candidate IDs", () => {
    const questions = bank("external-classic");
    expect(() => selectPublishedDiagnosticQuestions("external-classic", [...questions, questions[0]])).toThrow();
  });
});
