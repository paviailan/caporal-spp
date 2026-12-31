import {describe,it,expect} from "vitest";
import {spvAdminFireLessonDrafts} from "./spv-admin-fire-lesson-drafts";
import {mathsLessonDrafts} from "./maths-lesson-drafts";
import {readingLessonDrafts} from "./reading-lesson-drafts";
import {getTrackPedagogicalCatalog} from "../planning/catalog";
import {validateLessonDraft,requiredLessonStages,lessonCanPublish} from "../planning/lessons";
const byId=new Map(spvAdminFireLessonDrafts.map(d=>[d.chapterId,d.content]));
describe("SPV original culture and fire lessons",()=>{
 it("covers the exact 9 chapters and 18 objectives without overlap",()=>{
  const catalog=getTrackPedagogicalCatalog("external-spv");
  const chapters=catalog.domains.filter(d=>["spv-admin","spv-fire"].includes(d.id)).flatMap(d=>d.chapters.map(c=>({domain:d,...c})));
  expect(chapters).toHaveLength(9);
  expect(spvAdminFireLessonDrafts).toHaveLength(9);
  for(const d of spvAdminFireLessonDrafts){
   const c=chapters.find(c=>c.id===d.chapterId)!;
   expect(d.track).toBe("external-spv");expect(d.domainId).toBe(c.domain.id);
   expect(d.content.objectiveIds).toEqual(c.learningObjectiveIds);expect(d.version).toBe(1);
   expect(c.domain.requiresExpertValidation).toBe(true);
   expect(validateLessonDraft(d)).toEqual(d);
  }
  expect(new Set(spvAdminFireLessonDrafts.flatMap(d=>d.content.objectiveIds)).size).toBe(18);
  const all=[...readingLessonDrafts,...mathsLessonDrafts,...spvAdminFireLessonDrafts];
  expect(all).toHaveLength(33);
  expect(new Set(all.map(d=>d.track+":"+d.chapterId+":"+d.version)).size).toBe(33);
 });
 it("requires official traceable sources per lesson and never treats drafts as validated",()=>{
  for(const d of spvAdminFireLessonDrafts){
   expect(d.content.sources[0].reference).toContain("Article 2");
   expect(d.content.sources.length).toBeGreaterThan(1);
   expect(d.content.sources.every(s=>s.verifiedAt==="2026-12-31")).toBe(true);
   for(const s of d.content.sources.slice(1)){
    if(d.domainId==="spv-fire"){
     expect(s.url).toMatch(/^https:\/\/www\.securite-civile\.interieur\.gouv\.fr\/.*\.pdf#page=\d+$/);
     expect(s.reference).toMatch(/^p\. \d+ — /);
    }else expect(s.url).toMatch(/^https:\/\/www\.legifrance\.gouv\.fr\/codes\/article_lc\/LEGIARTI\d+\/$/);
   }
  }
  expect(requiredLessonStages(true)).toEqual(["source","pedagogical","expert"]);
  expect(lessonCanPublish("draft",[],true)).toBe(false);
  expect(lessonCanPublish("draft",[{stage:"source",decision:"approved"},{stage:"pedagogical",decision:"approved"}],true)).toBe(false);
 });
 it("checks distinct administrative scenarios against the controlling articles",()=>{
  expect(byId.get("SPV-ADM-01")!.exercise.answer).toBe("Conseil régional ; Gouvernement ; préfecture.");
  expect(byId.get("SPV-ADM-02")!.example.answer).toBe("Le règlement opérationnel ; le préfet, après avis du conseil d'administration du SIS.");
  expect(byId.get("SPV-ADM-02")!.exercise.answer).toContain("COS sous l'autorité du DOS");
  expect(byId.get("SPV-ADM-03")!.exercise.answer).toBe("Non.");
  expect(byId.get("SPV-ADM-03")!.exercise.reasoning).toContain("deux conditions cumulatives");
 });
 it("checks conceptual fire answers and distinguishes facts, risks and commands",()=>{
  expect(byId.get("SPV-INC-01")!.example.answer).toBe("La division.");
  expect(byId.get("SPV-INC-02")!.example.answer).toContain("reste à confirmer");
  expect(byId.get("SPV-INC-03")!.example.answer).toBe("Le sauvetage.");
  expect(byId.get("SPV-INC-03")!.exercise.answer).toBe("Mise en sécurité ; balance bénéfice-risque.");
  expect(byId.get("SPV-INC-04")!.example.answer).toBe("Non : la première est un volume, la seconde un débit.");
  expect(byId.get("SPV-INC-05")!.example.answer).toBe("Le refroidissement du combustible.");
  expect(byId.get("SPV-INC-05")!.exercise.answer).toContain("flashover");
  expect(byId.get("SPV-INC-06")!.exercise.answer).toBe("Permettre l'extinction complète et détecter une reprise de feu.");
 });
});
