import { describe, expect, it } from "vitest";
import { classicQuestionDrafts, spvReadingQuestionDrafts } from "../content/classic-question-drafts";
import { sampleClassicArithmeticQuestions } from "../content/sample-classic-arithmetic";
import { getTrackPedagogicalCatalog } from "./catalog";
import { assertBankQuestionValid, isQuestionAvailableForPractice } from "./question-bank";

describe("original question drafts", () => {
  const classic = [...classicQuestionDrafts, ...sampleClassicArithmeticQuestions];
  const all = [...classic, ...spvReadingQuestionDrafts];
  it("uses unique IDs, valid catalogue links and four distinct options, without publishing any exercise", () => {
    expect(new Set(all.map(q => q.id)).size).toBe(all.length);
    for (const q of all) {
      expect(() => assertBankQuestionValid(q, getTrackPedagogicalCatalog(q.track))).not.toThrow();
      expect(q.status).toBe("draft");
      expect(isQuestionAvailableForPractice(q)).toBe(false);
    }
  });
  it("covers every objective of the classic catalogue with at least one draft", () => {
    expect(new Set(classic.map(q => q.learningObjectiveId))).toEqual(new Set(
      getTrackPedagogicalCatalog("external-classic").domains.flatMap(d => d.chapters.flatMap(c => c.learningObjectiveIds))));
  });
  it("covers the common reading skills for SPV without claiming operational coverage", () => {
    expect(new Set(spvReadingQuestionDrafts.map(q => q.learningObjectiveId))).toEqual(new Set(
      getTrackPedagogicalCatalog("external-spv").domains.find(d => d.id === "text-document")!.chapters.flatMap(c => c.learningObjectiveIds)));
    expect(spvReadingQuestionDrafts).toHaveLength(15);
  });
});
