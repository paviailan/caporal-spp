import {describe,it,expect} from "vitest";
import {displayedMockRemaining,formatMockRemaining,mockPlayerProgress,toggledMockChoice} from "./full-mock-player";
import {projectFullMockSession,type FullMockSession} from "./full-mock-session";
import {syntheticDraft} from "./full-mock-subject.fixture";
describe("full mock candidate timer and navigation",()=>{
 it("uses only the elapsed monotonic time since the server anchor, never negative or over 60 min",()=>{
  expect(displayedMockRemaining({receivedAt:100,seconds:3600},100)).toBe(3600);
  expect(displayedMockRemaining({receivedAt:100,seconds:3600},2100)).toBe(3598);
  expect(displayedMockRemaining({receivedAt:100,seconds:1},2100)).toBe(0);
  expect(displayedMockRemaining({receivedAt:900,seconds:4000},500)).toBe(3600);
  expect(formatMockRemaining(3600)).toBe("60:00");expect(formatMockRemaining(59)).toBe("0:59");expect(formatMockRemaining(-1)).toBe("0:00");
 });
 it("toggles independent choices in stable option order, not replacing other selections",()=>{
  expect(toggledMockChoice(["C"],"A")).toEqual(["A","C"]);
  expect(toggledMockChoice(["A","C"],"C")).toEqual(["A"]);
  expect(toggledMockChoice(["A"],"A")).toEqual([]);
 });
 it("counts only answers with at least one choice and resumes at the first unanswered question",()=>{
  const draft=syntheticDraft();
  const s:FullMockSession={id:"test",subjectId:draft.id,version:1,subjectTitle:draft.title,part:draft.parts[0],status:"in-progress",startedAt:"2026-12-31T12:00:00Z",finishedAt:null,answers:{R01:["A","C"],R02:[],R03:["B"]},result:null};
  expect(mockPlayerProgress(projectFullMockSession(s,"2026-12-31T12:00:10Z"))).toEqual({answered:2,unanswered:23,firstUnanswered:1});
 });
});
