import {describe,it,expect} from "vitest";
import {syntheticDraft} from "./full-mock-subject.fixture";
import {createMockRevisedDraft,editableMockContent,parseMockEditableContent,parseMockRevisionAction} from "./full-mock-authoring";
import type {MockEditableContent} from "./full-mock-authoring";
const base=syntheticDraft(),action={action:"create-version",subjectId:base.id,baseVersion:1,content:editableMockContent(base),confirmed:true};
describe("full mock private authoring boundary",()=>{
 it("derives version, draft status and date from the server input, preserves original and normalizes answer order",()=>{
  const changed=structuredClone(action.content);changed.title="  Correction synthétique  ";changed.parts[0].questions[0].correctOptionIds=["C","A"];
  const parsed=parseMockRevisionAction({...action,content:changed});
  const next=createMockRevisedDraft(base,parsed.content,"2026-12-31");
  expect(next).toMatchObject({title:"Correction synthétique",id:base.id,version:2,track:base.track,status:"draft",authoredAt:"2026-12-31",requiredReviews:["source","pedagogical"]});
  expect(next.parts[0].questions[0].correctOptionIds).toEqual(["A","C"]);
  expect(base.version).toBe(1);expect(base.title).toBe("Brouillon synthétique");
 });
 it("rejects identical content, including whitespace-only and reordered set of correct answers",()=>{
  const c=structuredClone(action.content);c.title=" "+c.title+" ";c.parts[0].questions[0].correctOptionIds.reverse();
  expect(()=>createMockRevisedDraft(base,c,"2026-12-31")).toThrow(/Aucune modification/);
 });
 it.each([
  (c:MockEditableContent)=>{Object.assign(c,{status:"published"})},
  (c:MockEditableContent)=>{c.sources[0].url="javascript:alert(1)"},
  (c:MockEditableContent)=>{c.sources[0].url="https://user:pw@example.test/a"},
  (c:MockEditableContent)=>{c.sources[0].url="http://example.test/a"},
  (c:MockEditableContent)=>{c.parts[0].questions[0].prompt="a".repeat(3001)},
  (c:MockEditableContent)=>{c.parts[0].questions[0].options[0].text="\u0000"},
  (c:MockEditableContent)=>{c.parts[0].questions[0].correctOptionIds=["A","A"]},
  (c:MockEditableContent)=>{c.parts[0].questions[0].correctOptionIds=["A","B","C","D"]},
  (c:MockEditableContent)=>{c.parts[1].durationMinutes=15 as 60},
  (c:MockEditableContent)=>{c.parts[0].documents[0].text=""}
 ])("rejects malformed or out-of-bound content",change=>{
  const c=structuredClone(action.content);change(c);expect(()=>parseMockEditableContent(c)).toThrow();
 });
 it.each([
  (c:MockEditableContent)=>{c.parts[0].questions[0].objectiveIds=["MATH-01-OBJ-01"]},
  (c:MockEditableContent)=>{c.parts[0].questions[0].evidenceSectionIds=["D999"]},
  (c:MockEditableContent)=>{c.parts[0].questions[0].options[1].text=c.parts[0].questions[0].options[0].text}
 ])("rejects invalid mapping or duplicate options against the catalogue and document",change=>{
  const c=structuredClone(action.content);change(c);expect(()=>createMockRevisedDraft(base,c,"2026-12-31")).toThrow(/Vérifie la structure/);
 });
 it("does not accept actor, new status/version or unconfirmed action",()=>{
  for(const a of [{...action,actorId:"spoofed"},{...action,version:2},{...action,confirmed:false},{...action,baseVersion:"1"},{...action,baseVersion:2147483647}])expect(()=>parseMockRevisionAction(a)).toThrow();
  expect(()=>createMockRevisedDraft(base,{...action.content,title:"Changed"},"2026-02-31")).toThrow(/Date/);
 });
});
