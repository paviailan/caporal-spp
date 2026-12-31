import { describe, expect, it } from "vitest";
import { buildCandidateWeeklyReview } from "./candidate-weekly-review";
import { buildLearningProgress } from "./learning-progress";
import { recordPracticeAnswer } from "./practice-session";
import type { CandidatePreparation } from "./candidate-account";
import type { CandidateProgramRecord, CandidateProgramSessionState } from "./candidate-program-service";
import type { ProgramSession } from "./program";
const preparation: CandidatePreparation = {
  id:"prep",candidateId:"user",track:"external-classic",status:"active",createdAt:"2026-12-01T00:00:00.000Z",updatedAt:"2026-12-01T00:00:00.000Z",version:1,
  targetExamDate:"2027-01-20",weeklyAvailability:[{weekday:3,minutes:60},{weekday:5,minutes:40}],weeklyTargetMinutes:100,physicalPreparationEnabled:false
};
function fixture() {
  const mk=(id:string,date:string,chapterId:string,durationMinutes:number):ProgramSession=>({id,date,chapterId,durationMinutes,track:"external-classic",weekNumber:1,title:id,type:"practice",priority:50});
  const sessions=[mk("a","2026-12-23","MATH-01",30),mk("b","2026-12-25","MATH-02",20),mk("c","2026-12-30","MATH-02",40)];
  const approved:CandidateProgramRecord={id:"plan",candidateId:"user",preparationId:"prep",diagnosticId:"diagnostic",track:"external-classic",planVersion:1,catalogVersion:"v1",startDate:"2026-12-01",targetExamDate:"2027-01-20",status:"approved",createdAt:"2026-12-01T00:00:00.000Z",updatedAt:"2026-12-01T00:00:00.000Z",program:{track:"external-classic",startDate:"2026-12-01",examDate:"2027-01-20",generatedAtVersion:1,weeks:[{weekNumber:1,phase:"foundations",startDate:"2026-12-23",endDate:"2026-12-30",plannedMinutes:90,availableMinutes:100,sessions}],totalPlannedMinutes:90,totalAvailableMinutes:100,warnings:[],unscheduledChapterIds:[],unscheduledReviewChapterIds:[],unscheduledMockExamWeeks:[],unscheduledOralPracticeWeeks:[]}};
  const states:CandidateProgramSessionState[]=sessions.map(session=>({programId:"plan",sessionId:session.id,status:session.id==="a"?"completed":session.id==="b"?"missed":"pending",originalDate:session.date,scheduledDate:session.date,title:session.title,sessionType:session.type,durationMinutes:session.durationMinutes,...(session.id==="a"?{actualDurationMinutes:35}:{}),updatedAt:"2026-12-30T00:00:00.000Z"}));
  const question={id:"q1",version:1,track:"external-classic" as const,chapterId:"MATH-01",difficulty:2 as const,status:"published" as const,options:[{id:"A",text:"A"},{id:"B",text:"B"},{id:"C",text:"C"},{id:"D",text:"D"}],correctOptionId:"A",explanation:"correct"};
  const answers=[recordPracticeAnswer(question,"B","2026-12-23T12:00:00.000Z","answer","session"),{...recordPracticeAnswer({...question,id:"q2"},"A","2026-12-24T12:00:00.000Z","invalid","session"),invalidated:true}];
  const progress=buildLearningProgress("external-classic",answers,[{chapterId:"MATH-01",importance:4},{chapterId:"MATH-02",importance:4}],"2026-12-30");
  return {today:"2026-12-30",preparation,approved,states,progress};
}
describe("candidate weekly review preview",()=>{
  it("uses previous calendar week and counts valid answers separately from session completion",()=>{
    const result=buildCandidateWeeklyReview(fixture());
    expect(result).toMatchObject({previousStart:"2026-12-21",previousEnd:"2026-12-27",plannedSessions:2,completedSessions:1,missedSessions:1,actualMinutes:35,validAnswers:1,accuracy:0,currentReservedMinutes:40});
  });
  it("does not report planned minutes as actual work when duration is unknown",()=>{
    const input=fixture();
    const states=input.states.map(state=>({...state,actualDurationMinutes:undefined}));
    expect(buildCandidateWeeklyReview({...input,states})).toMatchObject({actualMinutes:0,completedWithoutDuration:1});
  });
  it("proposes only evidenced due topics, respecting available time without changing any input",()=>{
    const input=fixture();const snapshot=JSON.stringify(input);const result=buildCandidateWeeklyReview(input);
    expect(result.suggestions).toMatchObject([{chapterId:"MATH-01",date:"2026-12-30",minutes:20}]);
    expect(JSON.stringify(input)).toBe(snapshot);
  });
  it("does not propose when the weekly target is already reserved",()=>{
    const input=fixture();
    expect(buildCandidateWeeklyReview({...input,preparation:{...input.preparation,weeklyTargetMinutes:40}}).suggestions).toEqual([]);
  });
  it.each(["learning","practice","mock-exam","oral-practice","prerequisite","today","completed","missed","skipped","priority","daily-overload"] as const)("does not substitute protected session: %s",kind=>{
    const input=fixture();
    const session={...input.approved.program.weeks[0].sessions[2],id:"d",date:"2027-01-01",chapterId:"MATH-05",durationMinutes:20,type:"review" as ProgramSession["type"],priority:20};
    if (kind==="learning"||kind==="practice"||kind==="mock-exam"||kind==="oral-practice") session.type=kind;
    if (kind==="prerequisite") session.chapterId="MATH-02";
    if (kind==="today") session.date=input.today;
    if (kind==="priority") session.priority=90;
    input.approved.program.weeks[0].sessions.push(session);
    input.states.push({...input.states[2],sessionId:session.id,originalDate:session.date,scheduledDate:session.date,sessionType:session.type,durationMinutes:20,status:kind==="completed"||kind==="missed"||kind==="skipped"?kind:"pending"});
    input.preparation={...input.preparation,weeklyTargetMinutes:60,weeklyAvailability:kind==="daily-overload"?[{weekday:3,minutes:60},{weekday:5,minutes:10}]:input.preparation.weeklyAvailability};
    expect(buildCandidateWeeklyReview(input).suggestions).toEqual([]);
  });
  it("rejects foreign program states and cross-track evidence",()=>{
    const input=fixture();
    expect(()=>buildCandidateWeeklyReview({...input,states:[...input.states.slice(1),{...input.states[0],programId:"foreign"}]})).toThrow();
    expect(()=>buildCandidateWeeklyReview({...input,progress:{...input.progress,track:"external-spv"}})).toThrow();
  });
  it("does not offer sessions after the target exam date",()=>{
    const input=fixture();
    expect(buildCandidateWeeklyReview({...input,approved:{...input.approved,targetExamDate:"2026-12-30"}}).suggestions).toEqual([]);
  });
});
