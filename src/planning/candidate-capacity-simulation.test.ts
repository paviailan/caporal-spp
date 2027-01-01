import {describe,it,expect} from "vitest";
import {performance} from "node:perf_hooks";
import {buildCandidateDiagnosticBlueprint,type SelfAssessmentLevel} from "./candidate-diagnostic";
import {buildCandidateInitialProgram} from "./candidate-initial-program";
import type {CandidatePreparation} from "./candidate-account";
import type {CandidateDiagnosticRecord} from "./candidate-diagnostic-service";
const id=(kind:number,i:number)=>`${String(kind).padStart(8,"0")}-0000-4000-8000-${String(i+1).padStart(12,"0")}`;
const date=(offset:number)=>new Date(Date.UTC(2027,0,1+offset)).toISOString().slice(0,10);
const levels:SelfAssessmentLevel[]=["not-started","beginner","developing","comfortable"];
/** Offline robustness simulation, not a simultaneous HTTP load or hosting benchmark. */
describe("500 independent synthetic candidate plans",()=>{
 it("preserves calendar, track, daily and weekly budgets for both real catalogues",()=>{
  const latencies:number[]=[];let sessionCount=0;
  for(let i=0;i<500;i++){
   const track=i%2===0?"external-classic":"external-spv";
   const blueprint=buildCandidateDiagnosticBlueprint(track),startDate=date(i%7),examDate=i%5===0?"2027-11-25":date(i%7+14+(i*13)%315);
   const availability=[{weekday:i%7,minutes:30+(i%5)*30},{weekday:(i+2)%7,minutes:60+(i%4)*30},{weekday:(i+4)%7,minutes:45+(i%3)*30}];
   const target=Math.min(availability.reduce((n,a)=>n+a.minutes,0),30+(i%7)*30);
   const candidateId=id(1,i),prepId=id(2,i);
   const preparation:CandidatePreparation={id:prepId,candidateId,track,status:"active",createdAt:startDate+"T00:00:00Z",updatedAt:startDate+"T00:00:00Z",version:1,targetExamDate:examDate,weeklyAvailability:availability,weeklyTargetMinutes:target,physicalPreparationEnabled:i%3===0};
   const diagnostic:CandidateDiagnosticRecord={id:id(3,i),candidateId,preparationId:prepId,track,catalogVersion:blueprint.catalogVersion,status:"completed",createdAt:preparation.createdAt,updatedAt:preparation.updatedAt,completedAt:preparation.createdAt};
   const responses=blueprint.domains.flatMap(d=>d.chapters.map((c,j)=>({chapterId:c.id,level:levels[(i+j)%levels.length]})));
   const chapters=new Set(responses.map(r=>r.chapterId));
   const before=performance.now();const {program}=buildCandidateInitialProgram({preparation,diagnostic,responses,startDate,planVersion:1});latencies.push(performance.now()-before);
   expect(program.track).toBe(track);
   const ids=new Set<string>();let planned=0,available=0;
   for(const week of program.weeks){
    expect(week.availableMinutes).toBeLessThanOrEqual(target);expect(week.plannedMinutes).toBeLessThanOrEqual(week.availableMinutes);
    expect(week.plannedMinutes).toBe(week.sessions.reduce((n,s)=>n+s.durationMinutes,0));
    const daily=new Map<string,number>();
    for(const s of week.sessions){
     expect(s.track).toBe(track);expect(s.date>=startDate&&s.date<examDate).toBe(true);expect(s.durationMinutes).toBeGreaterThan(0);
     if(s.chapterId)expect(chapters.has(s.chapterId)).toBe(true);
     expect(ids.has(s.id)).toBe(false);ids.add(s.id);daily.set(s.date,(daily.get(s.date)??0)+s.durationMinutes);
    }
    for(const [d,m] of daily){const weekday=new Date(d+"T00:00:00Z").getUTCDay();expect(m).toBeLessThanOrEqual(availability.find(a=>a.weekday===weekday)?.minutes??0)}
    planned+=week.plannedMinutes;available+=week.availableMinutes;sessionCount+=week.sessions.length;
   }
   expect(program.totalPlannedMinutes).toBe(planned);expect(program.totalAvailableMinutes).toBe(available);
  }
  latencies.sort((a,b)=>a-b);console.info(JSON.stringify({offlineSyntheticPlans:500,classic:250,spv:250,sessions:sessionCount,p50Ms:Number(latencies[249].toFixed(2)),p95Ms:Number(latencies[474].toFixed(2)),maxMs:Number(latencies[499].toFixed(2))}));
 },30_000);
});
