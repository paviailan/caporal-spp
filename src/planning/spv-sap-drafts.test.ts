import { describe, expect, it } from "vitest";
import { spvSapDrafts } from "../content/spv-sap-drafts";
import { getTrackPedagogicalCatalog } from "./catalog";
import { assertBankQuestionValid, getQuestionPublicationBlockers, isQuestionAvailableForPractice } from "./question-bank";

describe("SPV SAP — July 2026 national PSE source pack",()=>{
  const catalog=getTrackPedagogicalCatalog("external-spv");
  const domain=catalog.domains.find(d=>d.id==="spv-sap")!;
  it("covers every objective in all 15 chapters with one original question and a precise fiche and page",()=>{
    expect(spvSapDrafts).toHaveLength(30);
    expect(new Set(spvSapDrafts.map(q=>q.id)).size).toBe(30);
    expect(new Set(spvSapDrafts.map(q=>q.learningObjectiveId))).toEqual(new Set(domain.chapters.flatMap(c=>c.learningObjectiveIds)));
    for(const q of spvSapDrafts){
      expect(()=>assertBankQuestionValid(q,catalog)).not.toThrow();
      const v=q.versions[0];
      expect(v.sources[0].reference).toMatch(/^\d{2}(AC|PR|FT)\d{2}, p\. \d+ — /);
      expect(v.sources[0].url).toMatch(/References-techniques-nationales-PSE_juillet-2026\.pdf#page=\d+$/);
    }
  });
  it("never exposes unreviewed content or bypasses required editorial reviews",()=>{
    for(const q of spvSapDrafts){
      expect(q.status).toBe("draft");
      expect(q.reviews).toEqual([]);
      expect(isQuestionAvailableForPractice(q)).toBe(false);
      expect(getQuestionPublicationBlockers(q,catalog)).toEqual(["Missing source validation","Missing pedagogical validation","Missing expert validation"]);
    }
  });
});
