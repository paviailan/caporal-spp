import {describe,it,expect} from "vitest";
import {spvSapLessonDrafts} from "./spv-sap-lesson-drafts";
import {spvAdminFireLessonDrafts} from "./spv-admin-fire-lesson-drafts";
import {mathsLessonDrafts} from "./maths-lesson-drafts";
import {readingLessonDrafts} from "./reading-lesson-drafts";
import {getTrackPedagogicalCatalog} from "../planning/catalog";
import {validateLessonDraft,lessonCanPublish,requiredLessonStages} from "../planning/lessons";
const byId=new Map(spvSapLessonDrafts.map(d=>[d.chapterId,d.content]));
describe("original SPV SAP conceptual lessons",()=>{
 it("covers the 15 SAP chapters and exact 30 objectives in expert domain",()=>{
  const domain=getTrackPedagogicalCatalog("external-spv").domains.find(d=>d.id==="spv-sap")!;
  expect(domain.requiresExpertValidation).toBe(true);
  expect(spvSapLessonDrafts.map(d=>d.chapterId)).toEqual(domain.chapters.map(c=>c.id));
  expect(spvSapLessonDrafts).toHaveLength(15);
  for(const d of spvSapLessonDrafts){
   expect(d.track).toBe("external-spv");expect(d.domainId).toBe(domain.id);expect(d.version).toBe(1);
   expect(d.content.objectiveIds).toEqual(domain.chapters.find(c=>c.id===d.chapterId)!.learningObjectiveIds);
   expect(validateLessonDraft(d)).toEqual(d);
  }
  expect(new Set(spvSapLessonDrafts.flatMap(d=>d.content.objectiveIds)).size).toBe(30);
  const all=[...readingLessonDrafts,...mathsLessonDrafts,...spvAdminFireLessonDrafts,...spvSapLessonDrafts];
  expect(all).toHaveLength(48);
  expect(new Set(all.map(d=>d.track+":"+d.chapterId+":"+d.version)).size).toBe(48);
 });
 it("records the verified programme, precise PSE page and source date",()=>{
  for(const d of spvSapLessonDrafts){
   expect(d.content.sources[0].url).toBe("https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000042591996");
   expect(d.content.sources.length).toBeGreaterThan(1);
   for(const s of d.content.sources.slice(1)){
    expect(s.reference).toMatch(/^\d{2}(AC|PR|FT)\d{2} · p\. \d+ — /);
    const page=s.reference.match(/p\. (\d+)/)![1];
    expect(s.url).toBe("https://www.securite-civile.interieur.gouv.fr/sites/securitecivile/files/medias/documents/2026-07/References-techniques-nationales-PSE_juillet-2026.pdf#page="+page);
    expect(s.verifiedAt).toBe("2026-12-31");
   }
  }
  expect(requiredLessonStages(true)).toEqual(["source","pedagogical","expert"]);
  expect(lessonCanPublish("draft",[],true)).toBe(false);
  expect(lessonCanPublish("draft",[{stage:"source",decision:"approved"},{stage:"pedagogical",decision:"approved"}],true)).toBe(false);
 });
 it("checks conceptual answers against distinct equipment, assessment and protection concepts",()=>{
  expect(byId.get("SPV-SAP-01")!.example.answer).toBe("L'oxymètre de pouls.");
  expect(byId.get("SPV-SAP-02")!.example.answer).toBe("La victime, les intervenants et les témoins.");
  expect(byId.get("SPV-SAP-03")!.example.answer).toBe("Non.");
  expect(byId.get("SPV-SAP-04")!.example.answer).toBe("La fonction neurologique.");
  expect(byId.get("SPV-SAP-05")!.exercise.answer).toBe("Les propos recueillis et les constatations ; la chronologie documente l'évolution.");
  expect(byId.get("SPV-SAP-06")!.exercise.reasoning).toContain("hypoglycémie peut imiter");
  expect(byId.get("SPV-SAP-07")!.example.answer).toBe("Une plaie ; une brûlure thermique.");
  expect(byId.get("SPV-SAP-08")!.example.answer).toBe("Une entorse.");
 });
 it("checks transport, circumstances, crisis, multiple casualty and roadside examples",()=>{
  expect(byId.get("SPV-SAP-09")!.example.answer).toBe("Le relevage.");
  expect(byId.get("SPV-SAP-10")!.exercise.answer).toBe("Non.");
  expect(byId.get("SPV-SAP-11")!.example.answer).toBe("Non.");
  expect(byId.get("SPV-SAP-12")!.example.answer).toBe("L'hypothermie.");
  expect(byId.get("SPV-SAP-13")!.example.answer).toBe("Non.");
  expect(byId.get("SPV-SAP-14")!.exercise.answer).toBe("Non.");
  expect(byId.get("SPV-SAP-15")!.example.answer).toBe("Le risque de suraccident.");
  // A correct chapter match never implies clinical certification.
  expect(byId.get("SPV-SAP-14")!.methods.join(" ")).toContain("aucune procédure de triage");
 });
});
