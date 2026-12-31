import { describe, expect, it } from "vitest";
import { spvAdministrationDrafts } from "../content/spv-administration-drafts";
import { getTrackPedagogicalCatalog } from "./catalog";
import { assertBankQuestionValid, getQuestionPublicationBlockers, isQuestionAvailableForPractice } from "./question-bank";

describe("SPV administrative culture drafts", () => {
  const catalog = getTrackPedagogicalCatalog("external-spv");
  it("has two sourced drafts for each administrative learning objective, not published", () => {
    const domain = catalog.domains.find(item => item.id === "spv-admin")!;
    expect(spvAdministrationDrafts).toHaveLength(12);
    expect(new Set(spvAdministrationDrafts.map(q => q.id)).size).toBe(12);
    for (const id of domain.chapters.flatMap(chapter => chapter.learningObjectiveIds)) {
      expect(spvAdministrationDrafts.filter(q => q.learningObjectiveId === id)).toHaveLength(2);
    }
    for (const question of spvAdministrationDrafts) {
      expect(() => assertBankQuestionValid(question, catalog)).not.toThrow();
      expect(question.status).toBe("draft");
      expect(isQuestionAvailableForPractice(question)).toBe(false);
      expect(getQuestionPublicationBlockers(question, catalog)).toEqual(expect.arrayContaining(["Missing source validation", "Missing pedagogical validation", "Missing expert validation"]));
      expect(question.versions[0].sources[0].url).toMatch(/^https:\/\/www\.legifrance\.gouv\.fr\//);
    }
  });
});
