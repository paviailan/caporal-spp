import {describe,it,expect,vi} from "vitest";
import {getOfficialAnnaleCatalogue,findOfficialAnnale,closeAnnalePractice,annaleDeadline,annalePracticeView,type AnnalePracticeSession} from "./official-annales";
import {createCandidateAnnaleService,parseAnnaleAction} from "./candidate-annale-service";
const prep="21000000-0000-4000-8000-000000000001",id="27000000-0000-4000-8000-000000000001",start="2026-12-31T12:00:00.000Z";
const at=(s:number)=>new Date(Date.parse(start)+s*1000).toISOString();
describe("public source links and personal annale timing",()=>{
 it.each(["external-classic","external-spv"] as const)("returns only the correct two official PDF parts for three verified sets in %s",track=>{
  const c=getOfficialAnnaleCatalogue(track);
  expect(c.sets).toHaveLength(3);expect(c.sets.map(s=>s.id)).toEqual(["aura-2025","aura-2023","aura-2021"]);
  for(const s of c.sets){
   expect(s.parts.map(p=>p.part)).toEqual(["reading",track==="external-classic"?"maths":"spv"]);
   expect(s.parts.every(p=>p.verifiedAt==="2026-12-31"&&p.durationMinutes===60)).toBe(true);
   for(const p of s.parts){
    expect(Object.keys(p).sort()).toEqual(["id","setId","organizer","year","part","title","url","durationMinutes","verifiedAt","calculator"].sort());
    expect(["www.cdg-aura.fr"]).toContain(new URL(p.url).hostname);
    expect(findOfficialAnnale(track,p.id)).toEqual(p);
   }
  }
  expect(c.references).toHaveLength(4);
  expect(findOfficialAnnale(track,"aura-2021-reading")?.calculator).toBe("not-specified");
  expect(findOfficialAnnale(track,"aura-2023-reading")?.calculator).toBe("not-allowed");
  if(track==="external-classic"){expect(findOfficialAnnale(track,"aura-2025-maths")?.calculator).toBe("non-programmable");expect(findOfficialAnnale(track,"aura-2023-maths")?.calculator).toBe("restricted-school-office");}
  expect(findOfficialAnnale(track,track==="external-classic"?"aura-2025-spv":"aura-2025-maths")).toBeUndefined();
  expect(findOfficialAnnale(track,"https://external.test")).toBeUndefined();
  const second=getOfficialAnnaleCatalogue(track);c.sets[0].parts[0].url="https://invalid";expect(second.sets[0].parts[0].url).not.toBe(c.sets[0].parts[0].url);
 });
 it("uses fixed one-hour server deadlines, exact expiration and early submission",()=>{
  const s:AnnalePracticeSession={id,resource:findOfficialAnnale("external-classic","aura-2025-reading")!,catalogueVersion:"2026-12-31.1",startedAt:start,finishedAt:null,status:"in-progress"};
  expect(annaleDeadline(s)).toBe(at(3600));expect(annalePracticeView(s,at(0)).remainingSeconds).toBe(3600);
  expect(closeAnnalePractice(s,at(3599))).toBe(s);expect(closeAnnalePractice(s,at(3599),true)).toMatchObject({status:"submitted",finishedAt:at(3599)});
  expect(closeAnnalePractice(s,at(3600),true)).toMatchObject({status:"expired",finishedAt:at(3600)});
  const expired=closeAnnalePractice(s,at(3800));expect(expired.finishedAt).toBe(at(3600));
  expect(annalePracticeView(expired,at(3900))).toMatchObject({remainingSeconds:0,elapsedSeconds:3600});
  expect(closeAnnalePractice(expired,at(4200),true)).toBe(expired);
 });
 it("allows only publisher identifiers and scoped start/close actions, without user answers or scores",async()=>{
  const a={action:"start",preparationId:prep,resourceId:"aura-2025-reading"},end={action:"submit",preparationId:prep,sessionId:id};
  expect(parseAnnaleAction(a)).toEqual(a);expect(parseAnnaleAction(end)).toEqual(end);
  for(const invalid of [{...a,resourceId:"https://bad.test"},{...a,startedAt:start},{...a,score:20},{...a,answers:[]},{...end,finishedAt:start},{...end,sessionId:"other"}])expect(()=>parseAnnaleAction(invalid)).toThrow();
  const workspace=vi.fn().mockResolvedValue({});
  const anon=createCandidateAnnaleService({authenticator:{getAuthenticatedUserId:async()=>null},repository:{workspace}});
  expect((await anon.performAction(a)).status).toBe(401);expect(workspace).not.toHaveBeenCalled();
  const service=createCandidateAnnaleService({authenticator:{getAuthenticatedUserId:async()=>id},repository:{workspace}});
  expect((await service.performAction(a)).status).toBe(200);expect(workspace).toHaveBeenCalledWith(id,a);
 });
});
