import { describe, it, expect, vi } from "vitest";
import { buildTimedPracticeAvailability, timedPracticeView } from "./candidate-timed-practice";
import { createTimedPracticeSession, recordMockExamAnswer, submitMockExam } from "./mock-exam-session";
import { gradeMockExamSession, type PrivateMockExamQuestionVersion } from "./mock-exam-grading";
import { createCandidateTimedPracticeService, parseTimedPracticeAction } from "./candidate-timed-practice-service";

const start = "2026-12-31T08:00:00.000Z";
const deadline = "2026-12-31T08:15:00.000Z";
const uuid = "11000000-0000-4000-8000-000000000001";
const bank: PrivateMockExamQuestionVersion[] = Array.from({length:10},(_,i)=>({
  id:"q"+i,version:1,track:"external-classic",domainId:"text-document",chapterId:"chapter",learningObjectiveId:"objective",
  prompt:"Texte "+i,difficulty:1,estimatedSeconds:30,status:"published",options:["a","b","c","d"].map(id=>({id,text:id})),
  explanation:"private correction",correctOptionId:"a"
}));
const make = () => createTimedPracticeSession({id:uuid,startedAt:start,track:"external-classic",subject:"reading",questions:bank});
describe("non-official timed practice",()=>{
  it("reports actual coverage separately from national format without claiming readiness",()=>{
    const spv = buildTimedPracticeAvailability("external-spv",{"text-document":15});
    expect(spv.official.available).toBe(false);
    expect(spv.official.parts.map(p=>p.durationMinutes)).toEqual([60,60]);
    expect(spv.practice.map(p=>[p.publishedCount,p.available])).toEqual([[15,true],[0,false]]);
    const classic = buildTimedPracticeAvailability("external-classic",{"text-document":9,"math-arithmetic":10});
    expect(classic.practice.map(p=>p.available)).toEqual([false,true]);
    expect(()=>buildTimedPracticeAvailability("external-classic",{"spv-fire":15})).toThrow();
  });
  it("makes a 15 minute training session, never copying the answer key",()=>{
    const s = make();
    expect(s.policyId).toBe("timed-training");
    expect(s.parts[0].durationMinutes).toBe(15);
    const v=timedPracticeView("reading",s,start,null);
    expect(v.progress.remainingSecondsOverall).toBe(900);
    expect(JSON.stringify(v)).not.toMatch(/correctOptionId|private correction|explanation/);
    expect(()=>createTimedPracticeSession({id:uuid,startedAt:start,track:"external-classic",subject:"specialty",questions:bank})).toThrow();
    expect(()=>createTimedPracticeSession({id:uuid,startedAt:start,track:"external-classic",subject:"reading",questions:bank.slice(0,9)})).toThrow();
    expect(()=>createTimedPracticeSession({id:uuid,startedAt:start,track:"external-spv",subject:"reading",questions:bank})).toThrow();
  });
  it("supports changed answers and enforces the deadline, then scores only after closure",()=>{
    let s=make();
    expect(()=>gradeMockExamSession({session:s,privateQuestionVersions:bank})).toThrow();
    s=recordMockExamAnswer(s,{questionId:"q0",selectedOptionId:"b",answeredAt:start});
    s=recordMockExamAnswer(s,{questionId:"q0",selectedOptionId:"a",answeredAt:"2026-12-31T08:14:59.999Z"});
    expect(()=>recordMockExamAnswer(s,{questionId:"q1",selectedOptionId:"a",answeredAt:deadline})).toThrow();
    s=submitMockExam(s,deadline);
    const { learningAttempts, ...result } = gradeMockExamSession({session:s,privateQuestionVersions:bank});
    expect(result).toMatchObject({correctAnswers:1,unansweredQuestions:9,accuracyPercent:10,status:"expired",finalizedAt:deadline});
    expect(timedPracticeView("reading",s,deadline,result).result?.answers[0].correctOptionId).toBe("a");
    expect(()=>timedPracticeView("reading",make(),start,result)).toThrow();
  });
  it("rejects client-supplied identity, time, keys or extra fields",()=>{
    expect(parseTimedPracticeAction({action:"start",subject:"reading"})).toEqual({action:"start",subject:"reading"});
    for (const body of [{action:"start",subject:"reading",track:"external-spv"},{action:"submit",sessionId:uuid,submittedAt:start},{action:"answer",sessionId:uuid,questionId:uuid,selectedOptionId:uuid,correct:true},{action:"answer",sessionId:uuid,questionId:uuid,selectedOptionId:"a"},{action:"start",subject:"official"}]) expect(()=>parseTimedPracticeAction(body)).toThrow();
  });
  it("does not call storage without a valid authenticated user",async()=>{
    const workspace=vi.fn();
    const service=createCandidateTimedPracticeService({authenticator:{getAuthenticatedUserId:async()=>null},repository:{workspace,history:vi.fn(),historyDetail:vi.fn()}});
    expect((await service.getWorkspace()).status).toBe(401);
    expect((await service.performAction({action:"start",subject:"reading"})).status).toBe(401);
    expect(workspace).not.toHaveBeenCalled();
  });
  it("uses only the authenticated user and parses before storage",async()=>{
    const workspace=vi.fn(async()=>({availability:buildTimedPracticeAvailability("external-classic",{}),current:null}));
    const service=createCandidateTimedPracticeService({authenticator:{getAuthenticatedUserId:async()=>uuid},repository:{workspace,history:vi.fn(),historyDetail:vi.fn()}});
    expect((await service.performAction({action:"start",subject:"reading",candidateId:"other"})).status).toBe(400);
    expect(workspace).not.toHaveBeenCalled();
    expect((await service.performAction({action:"start",subject:"reading"})).status).toBe(200);
    expect(workspace).toHaveBeenCalledWith(uuid,{action:"start",subject:"reading"});
  });
});
