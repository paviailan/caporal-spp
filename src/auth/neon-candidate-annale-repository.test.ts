import {describe,it,expect,vi} from "vitest";
import type {NeonCandidateClient,NeonCandidatePool} from "./neon-candidate-practice-repository";
import {createNeonCandidateAnnaleRepository} from "./neon-candidate-annale-repository";
const candidate="11000000-0000-4000-8000-000000000001",prep="21000000-0000-4000-8000-000000000001";
const start="2026-12-31T12:00:00.000Z",at=(seconds:number)=>new Date(Date.parse(start)+seconds*1000).toISOString();
function fixture(track="external-classic"){
 const calls:{text:string;values:unknown[]|undefined}[]=[],sessions:Record<string,unknown>[]=[];let now=start;
 const client:NeonCandidateClient={async query(text,values){
  calls.push({text,values});let rows:Record<string,unknown>[]=[];
  if(text.includes('from auth."user"'))rows=[{id:candidate}];
  else if(text.includes("from app_private.candidate_preparations"))rows=[{id:prep,track}];
  else if(text.includes("as server_time"))rows=[{server_time:now}];
  else if(text.startsWith("insert into app_private.candidate_annale_practice")){
   expect(values?.slice(0,3)).toEqual([candidate,prep,track]);sessions.push({id:values?.[3],resource_id:values?.[4],catalogue_version:values?.[5],resource_snapshot:JSON.parse(String(values?.[6])),status:"in-progress",started_at:values?.[7],finished_at:null});
  }else if(text.startsWith("update app_private.candidate_annale_practice")){
   expect(values?.slice(0,3)).toEqual([candidate,prep,track]);
   expect(text).toContain("when $5='expired' then started_at+interval '60 minutes'");
   const s=sessions.find(x=>x.id===values?.[3]&&x.status==="in-progress");if(s){s.status=values?.[4];s.finished_at=values?.[5];rows=[{id:s.id}];}
  }else if(text.includes("from app_private.candidate_annale_practice")){
   expect(values?.slice(0,3)).toEqual([candidate,prep,track]);
   rows=sessions.filter(s=>text.includes("status='in-progress'")?s.status==="in-progress":s.status!=="in-progress");
   if(text.includes("id=$4"))rows=rows.filter(s=>s.id===values?.[3]);
  }
  return {rows,rowCount:rows.length};
 },release:vi.fn()};
 return {repo:createNeonCandidateAnnaleRepository({connect:async()=>client} as NeonCandidatePool),calls,sessions,setNow(s:number){now=at(s)}};
}
describe("external annale repository",()=>{
 it("starts exactly one timer, resumes it, closes at the server deadline, then starts the other part",async()=>{
  const f=fixture();let w=await f.repo.workspace(candidate,{action:"start",preparationId:prep,resourceId:"aura-2025-reading"});
  const id=w.current!.session.id;expect(w.current!.remainingSeconds).toBe(3600);
  f.setNow(20);w=await f.repo.workspace(candidate);expect(w.current!.session.id).toBe(id);expect(w.current!.remainingSeconds).toBe(3580);
  await expect(f.repo.workspace(candidate,{action:"start",preparationId:prep,resourceId:"aura-2025-maths"})).rejects.toMatchObject({status:409});
  f.setNow(3610);w=await f.repo.workspace(candidate);expect(w.current).toBeNull();expect(w.recent[0]).toMatchObject({id,status:"expired",finishedAt:at(3600)});
  w=await f.repo.workspace(candidate,{action:"start",preparationId:prep,resourceId:"aura-2025-maths"});expect(w.current!.session.resource.part).toBe("maths");
  const second=w.current!.session.id;
  // A stale repeat of the old finish cannot close the second clock.
  w=await f.repo.workspace(candidate,{action:"submit",preparationId:prep,sessionId:id});expect(w.current!.session.id).toBe(second);
  f.setNow(3670);w=await f.repo.workspace(candidate,{action:"submit",preparationId:prep,sessionId:second});expect(w.current).toBeNull();expect(w.recent).toHaveLength(2);
  expect(f.calls.some(c=>/candidate_programs|candidate_program_session_states|candidate_diagnostics|candidate_timed_practice/.test(c.text))).toBe(false);
 });
 it("rejects foreign preparation, other-track subjects and unknown sessions",async()=>{
  const f=fixture("external-spv");
  for(const a of [{action:"start" as const,preparationId:prep,resourceId:"aura-2025-maths"},{action:"start" as const,preparationId:candidate,resourceId:"aura-2025-spv"},{action:"submit" as const,preparationId:prep,sessionId:candidate}])await expect(f.repo.workspace(candidate,a)).rejects.toMatchObject({status:404});
  expect(f.sessions).toHaveLength(0);
 });
});
