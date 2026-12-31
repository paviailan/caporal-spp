import {describe,it,expect} from "vitest";
import {syntheticDraft} from "./full-mock-subject.fixture";
import {exactMatchPoints,validateFullMockDraft,type FullMockDraft,type MockOptionId} from "./full-mock-subject";
describe("full mock subject draft schema",()=>{
 it("validates the two 60-minute parts, every chapter and explicit private draft status",()=>{
  const d=syntheticDraft();expect(validateFullMockDraft(d)).toBe(d);
  expect(d.parts.map(p=>p.durationMinutes)).toEqual([60,60]);
 });
 it("exact match is order independent; missing, additional, duplicate or empty selections earn zero",()=>{
  const q=syntheticDraft().parts[0].questions[0];
  expect(exactMatchPoints(q,["C","A"])).toBe(1);
  for(const answer of [[],["A"],["A","A"],["A","C","B"]] as MockOptionId[][])expect(exactMatchPoints(q,answer)).toBe(0);
 });
 it.each([
  (d:FullMockDraft)=>{d.parts[0].durationMinutes=15 as 60},
  (d:FullMockDraft)=>{d.parts[0].questions[0].correctOptionIds=["A","A"]},
  (d:FullMockDraft)=>{d.parts[0].questions[0].evidenceSectionIds=["ABSENT"]},
  (d:FullMockDraft)=>{d.parts[1].questions[0].objectiveIds=["TEXT-01-OBJ-01"]},
  (d:FullMockDraft)=>{d.parts[1].questions[0].options[0].text=d.parts[1].questions[0].options[1].text},
  (d:FullMockDraft)=>{d.parts[1].questions.pop()},
  (d:FullMockDraft)=>{d.status="published" as "draft"},
 ])("rejects malformed or non-draft subjects",change=>{
  const copy=syntheticDraft();change(copy);expect(()=>validateFullMockDraft(copy)).toThrow();
 });
});
