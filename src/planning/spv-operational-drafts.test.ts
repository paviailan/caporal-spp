import { describe,expect,it } from "vitest";
import { spvOperationalDrafts } from "../content/spv-operational-drafts";
import { spvSapDrafts } from "../content/spv-sap-drafts";
import { spvAdministrationDrafts } from "../content/spv-administration-drafts";
import { spvReadingQuestionDrafts } from "../content/classic-question-drafts";
import { getTrackPedagogicalCatalog } from "./catalog";
import { assertBankQuestionValid,getQuestionPublicationBlockers,isQuestionAvailableForPractice } from "./question-bank";

const catalog=getTrackPedagogicalCatalog("external-spv");
describe("SPV operational draft coverage",()=>{
  it("covers every objective in fire, diverse operations and operational techniques exactly once",()=>{
    const expected=catalog.domains.filter(d=>["spv-fire","spv-div","spv-top"].includes(d.id)).flatMap(d=>d.chapters.flatMap(c=>c.learningObjectiveIds));
    expect(spvOperationalDrafts).toHaveLength(40);
    expect(new Set(spvOperationalDrafts.map(q=>q.learningObjectiveId))).toEqual(new Set(expected));
    expect(new Set(spvOperationalDrafts.map(q=>q.id)).size).toBe(40);
    for(const q of spvOperationalDrafts){
      expect(()=>assertBankQuestionValid(q,catalog)).not.toThrow();
      expect(q.status).toBe("draft");expect(q.reviews).toEqual([]);
      expect(isQuestionAvailableForPractice(q)).toBe(false);
      expect(getQuestionPublicationBlockers(q,catalog)).toEqual(["Missing source validation","Missing pedagogical validation","Missing expert validation"]);
      for(const source of q.versions[0].sources){
        expect(source.url).toMatch(/^https:\/\//);
        expect(source.verifiedAt).toBe("2026-12-31");
        expect(source.reference.length).toBeGreaterThan(10);
      }
    }
  });
  it("covers the whole 91-objective catalogue at editorial draft level, including shared text questions",()=>{
    const all=[...spvOperationalDrafts,...spvSapDrafts,...spvAdministrationDrafts,...spvReadingQuestionDrafts];
    expect(new Set(all.map(q=>q.id)).size).toBe(all.length);
    expect(new Set(all.map(q=>q.learningObjectiveId))).toEqual(new Set(catalog.domains.flatMap(d=>d.chapters.flatMap(c=>c.learningObjectiveIds))));
    expect(all.length).toBe(97);
    expect(all.every(q=>q.status==="draft"&&q.reviews.length===0)).toBe(true);
  });
});
