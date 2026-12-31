import {describe,it,expect} from "vitest";
import {spvDivTopLessonDrafts} from "./spv-div-top-lesson-drafts";
import {spvSapLessonDrafts} from "./spv-sap-lesson-drafts";
import {spvAdminFireLessonDrafts} from "./spv-admin-fire-lesson-drafts";
import {mathsLessonDrafts} from "./maths-lesson-drafts";
import {readingLessonDrafts} from "./reading-lesson-drafts";
import {getTrackPedagogicalCatalog} from "../planning/catalog";
import {validateLessonDraft,lessonCanPublish,requiredLessonStages} from "../planning/lessons";
const byId=new Map(spvDivTopLessonDrafts.map(d=>[d.chapterId,d.content]));
describe("DIV and TOP original conceptual lessons",()=>{
 it("covers all 14 remaining SPV chapters and all objectives, expert domain only",()=>{
  const catalog=getTrackPedagogicalCatalog("external-spv"),selected=catalog.domains.filter(d=>["spv-div","spv-top"].includes(d.id));
  expect(selected.every(d=>d.requiresExpertValidation)).toBe(true);
  expect(spvDivTopLessonDrafts.map(d=>d.chapterId)).toEqual(selected.flatMap(d=>d.chapters.map(c=>c.id)));
  for(const d of spvDivTopLessonDrafts){
   expect(d.track).toBe("external-spv");expect(d.version).toBe(1);
   const domain=selected.find(x=>x.id===d.domainId)!;
   expect(d.content.objectiveIds).toEqual(domain.chapters.find(c=>c.id===d.chapterId)!.learningObjectiveIds);
   expect(validateLessonDraft(d)).toEqual(d);
  }
  expect(new Set(spvDivTopLessonDrafts.flatMap(d=>d.content.objectiveIds)).size).toBe(28);
 });
 it("covers every chapter and objective in both catalogues with a distinct version 1 draft",()=>{
  const all=[...readingLessonDrafts,...mathsLessonDrafts,...spvAdminFireLessonDrafts,...spvSapLessonDrafts,...spvDivTopLessonDrafts];
  expect(all).toHaveLength(62);
  expect(new Set(all.map(d=>d.track+":"+d.chapterId+":"+d.version)).size).toBe(62);
  for(const track of ["external-classic","external-spv"] as const){
   const expected=getTrackPedagogicalCatalog(track).domains.flatMap(d=>d.chapters);
   const actual=all.filter(d=>d.track===track);
   expect(actual).toHaveLength(track==="external-classic"?19:43);
   expect(actual.map(d=>d.chapterId).sort()).toEqual(expected.map(c=>c.id).sort());
   expect(actual.flatMap(d=>d.content.objectiveIds).sort()).toEqual(expected.flatMap(c=>c.learningObjectiveIds).sort());
   expect(new Set(actual.flatMap(d=>d.content.objectiveIds)).size).toBe(track==="external-classic"?55:91);
  }
 });
 it("has precise primary source references and requires human expert validation",()=>{
  for(const d of spvDivTopLessonDrafts){
   expect(d.content.sources[0].url).toBe("https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000042591996");
   expect(d.content.sources.length).toBeGreaterThan(1);
   for(const s of d.content.sources){
    expect(s.verifiedAt).toBe("2026-12-31");
    const host=new URL(s.url).hostname;
    expect(["www.legifrance.gouv.fr","www.securite-civile.interieur.gouv.fr","www.interieur.gouv.fr","pnrs.ensosp.fr","cegibat.grdf.fr","www.ign.fr"]).toContain(host);
    if(s.url.includes(".pdf#page=")&&host==="www.securite-civile.interieur.gouv.fr")expect(s.url).toMatch(new RegExp("#page="+s.reference.match(/^p\. (\d+)/)![1]+"$"));
   }
  }
  expect(requiredLessonStages(true)).toEqual(["source","pedagogical","expert"]);
  expect(lessonCanPublish("draft",[],true)).toBe(false);
  expect(lessonCanPublish("draft",[{stage:"source",decision:"approved"},{stage:"pedagogical",decision:"approved"}],true)).toBe(false);
 });
 it("checks conceptual distinctions and recomputes the original map exercises",()=>{
  expect(byId.get("SPV-DIV-01")!.example.answer).toBe("Une opération d'épuisement.");
  expect(byId.get("SPV-DIV-02")!.example.answer).toBe("Non.");
  expect(byId.get("SPV-DIV-03")!.example.answer).toBe("Le matériel de contention.");
  expect(byId.get("SPV-DIV-04")!.example.answer).toContain("danger mécanique");
  expect(byId.get("SPV-DIV-05")!.example.answer).toBe("Non.");
  expect(byId.get("SPV-DIV-06")!.exercise.answer).toContain("réévaluée et signalée");
  expect(byId.get("SPV-TOP-01")!.example.answer).toContain("réserve d'air comprimé");
  expect(byId.get("SPV-TOP-02")!.example.answer).toBe("La corde semi-statique.");
  expect(byId.get("SPV-TOP-03")!.example.answer).toBe("Une échelle à coulisse.");
  expect(byId.get("SPV-TOP-04")!.example.answer).toBe("Non.");
  expect(byId.get("SPV-TOP-05")!.example.answer).toBe(3.2*25000/100+" m.");
  expect(byId.get("SPV-TOP-05")!.exercise.answer).toBe((2.6*50000/100000).toString().replace(".",",")+" km ; "+(330-320)+" m.");
  expect(byId.get("SPV-TOP-06")!.example.answer).toBe("Le second.");
  expect(byId.get("SPV-TOP-07")!.example.answer).toBe("Améliorer la visibilité ; transmettre des informations.");
  expect(byId.get("SPV-TOP-08")!.exercise.answer).toContain("signaler sans délai");
 });
});
