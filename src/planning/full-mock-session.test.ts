import {describe,it,expect} from "vitest";
import {syntheticDraft} from "./full-mock-subject.fixture";
import {gradeFullMockPart,normalizeMockChoices,projectFullMockSession,setMockAnswer,type FullMockSession} from "./full-mock-session";
import {parseFullMockAction} from "./candidate-full-mock-service";
const draft=syntheticDraft(),part=draft.parts[0],start="2026-12-31T12:00:00.000Z";
const prep="21000000-0000-4000-8000-000000000001",id="31000000-0000-4000-8000-000000000001";
describe("full exam exact multiple selection and public projection",()=>{
 it("scores only exact sets, allows changing/clearing answers, and uses all questions in denominator",()=>{
  let a=setMockAnswer(part,{},"R01",["C","A"]);expect(a.R01).toEqual(["A","C"]);
  a=setMockAnswer(part,a,"R02",["B"]);a=setMockAnswer(part,a,"R03",["A","B"]);
  expect(gradeFullMockPart(part,a)).toMatchObject({points:2,total:25,percentage:8});
  a=setMockAnswer(part,a,"R01",["A"]);expect(gradeFullMockPart(part,a)).toMatchObject({points:1,total:25,percentage:4});
  a=setMockAnswer(part,a,"R02",[]);expect(a.R02).toBeUndefined();expect(gradeFullMockPart(part,a).points).toBe(0);
  expect(()=>setMockAnswer(part,a,"M01",["A"])).toThrow(/introuvable/);
 });
 it("never includes answer keys, explanations or objective hints in the active dto",()=>{
  const s:FullMockSession={id,subjectId:draft.id,version:1,subjectTitle:draft.title,part,status:"in-progress",startedAt:start,finishedAt:null,answers:{R01:["B"]},result:null};
  const v=projectFullMockSession(s,"2026-12-31T12:00:01.100Z");
  expect(v.remainingSeconds).toBe(3599);expect(v.deadlineAt).toBe("2026-12-31T13:00:00.000Z");expect(v.answers).toEqual({R01:["B"]});
  expect(JSON.stringify(v)).not.toMatch(/correctOptionIds|explanation|objectiveIds|evidenceSectionIds|Correction synthétique/);
  expect(v.part.documents).toHaveLength(1);
 });
 it("rejects malformed, duplicate or untrusted selections and extra action fields",()=>{
  for(const a of [["A","A"],["X"],"A",["A","B","C","D","E"]])expect(()=>normalizeMockChoices(a)).toThrow();
  expect(parseFullMockAction({action:"answer",preparationId:prep,sessionId:id,questionId:"R01",selectedOptionIds:["C","A"]})).toMatchObject({selectedOptionIds:["A","C"]});
  for(const a of [{action:"start",preparationId:prep,subjectId:draft.id,version:1,partId:"maths-qcm",durationMinutes:1},{action:"submit",preparationId:prep,sessionId:id,score:100},{action:"answer",preparationId:prep,sessionId:id,questionId:"R01",selectedOptionIds:["A","A"]}])expect(()=>parseFullMockAction(a)).toThrow();
 });
});
