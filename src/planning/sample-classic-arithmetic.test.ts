import { describe, expect, it } from "vitest";
import { getTrackPedagogicalCatalog } from "./catalog";
import { assertBankQuestionValid, isQuestionAvailableForPractice } from "./question-bank";
import { sampleClassicArithmeticQuestions } from "../content/sample-classic-arithmetic";

describe("pilot classic arithmetic question set", () => {
  const catalog = getTrackPedagogicalCatalog("external-classic");

  it("contains six distinct questions attached to the first arithmetic chapter", () => {
    expect(sampleClassicArithmeticQuestions).toHaveLength(6);
    expect(new Set(sampleClassicArithmeticQuestions.map((question) => question.id)).size).toBe(6);
    expect(sampleClassicArithmeticQuestions.every((question) =>
      question.track === "external-classic"
      && question.domainId === "math-arithmetic"
      && question.chapterId === "MATH-01"
    )).toBe(true);
  });

  it("validates every question against the catalogue and its editorial schema", () => {
    for (const question of sampleClassicArithmeticQuestions) {
      expect(() => assertBankQuestionValid(question, catalog)).not.toThrow();
      expect(question.versions[0].sources[0].type).toBe("original-content");
    }
  });

  it("keeps all pilot questions out of candidate practice until reviews approve publication", () => {
    for (const question of sampleClassicArithmeticQuestions) {
      expect(question.status).toBe("draft");
      expect(isQuestionAvailableForPractice(question)).toBe(false);
    }
  });

  it("covers both learning objectives of MATH-01", () => {
    expect(new Set(sampleClassicArithmeticQuestions.map((question) => question.learningObjectiveId)))
      .toEqual(new Set(["MATH-01-OBJ-01", "MATH-01-OBJ-02"]));
  });
});
