import {describe,it,expect,vi} from "vitest";
import type {NeonCandidateClient,NeonCandidatePool} from "./neon-candidate-practice-repository";
import {createNeonCandidateFullMockRepository} from "./neon-candidate-full-mock-repository";
import {syntheticDraft} from "../planning/full-mock-subject.fixture";
const candidate="11000000-0000-4000-8000-000000000001",prep="21000000-0000-4000-8000-000000000001",other="11000000-0000-4000-8000-000000000002";
const start="2026-12-31T12:00:00.000Z",at=(s:number)=>new Date(Date.parse(start)+s*1000).toISOString();
const draft=syntheticDraft();
function fixture(track="external-classic",published=true,subject=draft,mode:"published"|"beta"="published"){
 let now=start;
 const table=mode==="beta"?"app_private.candidate_beta_mock_sessions":"app_private.candidate_full_mock_sessions";
 const sessions:Record<string,any>[]=[],calls:{text:string;values:unknown[]|undefined}[]=[];
 const isExpired=(s:Record<string,any>)=>Date.parse(now)>=Date.parse(s.started_at)+3600000;
 const client:NeonCandidateClient={async query(text,values){
  calls.push({text,values});let rows:Record<string,unknown>[]=[];
  if(text.includes('from auth."user"'))rows=[{id:candidate}];
  else if(text.includes("from app_private.candidate_preparations"))rows=[{id:prep,track}];
  else if(text.includes("as server_time"))rows=[{server_time:now}];
  else if(text.startsWith("select p.subject_id")){if(published&&track===subject.track)rows=[{subject_id:subject.id,version:1,title:subject.title,parts:subject.parts.map(p=>({id:p.id,title:p.title,durationMinutes:60,questionCount:p.questions.length}))}];}
  else if(text.startsWith("select d.content->'sources'")){if(track===subject.track&&values?.[1]===subject.id&&values?.[2]===subject.version)rows=[{sources:subject.sources}];}
  else if(text.startsWith("select d.content")){if(published&&track===subject.track&&(values?.length===1||values?.[1]===subject.id&&values?.[2]===1))rows=[{content:subject}];}
  else if(text.startsWith("insert into "+table)){
   expect(values?.slice(0,3)).toEqual([candidate,prep,track]);
   const s={id:values?.[3],subject_id:values?.[4],version:values?.[5],subject_title:values?.[6],part_id:values?.[7],part_snapshot:JSON.parse(String(values?.[8])),status:"in-progress",answers:{},started_at:now,finished_at:null,result_snapshot:null};sessions.unshift(s);rows=[s];
  }else if(text.startsWith("update "+table)){
   expect(values?.slice(0,3)).toEqual([candidate,prep,track]);
   const s=sessions.find(s=>s.id===values?.[3]&&s.status==="in-progress");
   if(s&&text.includes("set answers=")){if(!isExpired(s)){s.answers=JSON.parse(String(values?.[4]));rows=[s];}}
   else if(s){if(!values?.[5]||isExpired(s)){
    expect(text).toContain("started_at+interval '60 minutes'");
    s.status=isExpired(s)?"expired":"submitted";s.finished_at=isExpired(s)?new Date(Date.parse(s.started_at)+3600000).toISOString():now;s.result_snapshot=JSON.parse(String(values?.[4]));rows=[s];
   }}
  }else if(text.includes("from "+table)){
   expect(values?.slice(0,3)).toEqual([candidate,prep,track]);
   const found=sessions.filter(s=>text.includes("status='in-progress'")?s.status==="in-progress":s.status!=="in-progress").filter(s=>!text.includes("id=$4")||s.id===values?.[3]);
   rows=found.map(s=>text.includes("as points")?{...s,points:s.result_snapshot.points,total:s.result_snapshot.total,percentage:s.result_snapshot.percentage}:{...s,deadline_reached:isExpired(s)});
  }
  return {rows,rowCount:rows.length};
 },release:vi.fn()};
 return {repo:createNeonCandidateFullMockRepository({connect:async()=>client} as NeonCandidatePool,mode),sessions,calls,setNow(s:number){now=at(s)},withdraw(){published=false}};
}
describe("candidate full mock persistence",()=>{
 it("starts published part, saves exact choices and resumes, expires with frozen correction, then starts independent maths",async()=>{
  const f=fixture();let w=await f.repo.workspace(candidate,{action:"start",preparationId:prep,subjectId:draft.id,version:1,partId:"text-document-qcm"});
  const id=w.current!.id;expect(w.current!.remainingSeconds).toBe(3600);expect(w.result).toBeNull();
  expect(JSON.stringify(w)).not.toMatch(/correctOptionIds|explanation|Correction synthétique/);
  f.setNow(25);w=await f.repo.workspace(candidate,{action:"answer",preparationId:prep,sessionId:id,questionId:"R01",selectedOptionIds:["C","A"]});expect(w.current!.answers).toEqual({R01:["A","C"]});
  w=await f.repo.workspace(candidate);expect(w.current!.id).toBe(id);expect(w.current!.remainingSeconds).toBe(3575);
  await expect(f.repo.workspace(candidate,{action:"start",preparationId:prep,subjectId:draft.id,version:1,partId:"maths-qcm"})).rejects.toMatchObject({status:409});
  await expect(f.repo.workspace(candidate,{action:"result",preparationId:prep,sessionId:id})).rejects.toMatchObject({status:404});
  f.setNow(3610);w=await f.repo.workspace(candidate,{action:"answer",preparationId:prep,sessionId:id,questionId:"R01",selectedOptionIds:["B"]});
  expect(w.current).toBeNull();expect(w.result?.session).toMatchObject({status:"expired",finishedAt:at(3600),points:1,total:25});expect(w.result?.correction.items[0].selectedOptionIds).toEqual(["A","C"]);expect(w.result?.sources).toHaveLength(draft.sources.length);
  w=await f.repo.workspace(candidate,{action:"start",preparationId:prep,subjectId:draft.id,version:1,partId:"maths-qcm"});
  const second=w.current!.id;expect(w.current!.part.id).toBe("maths-qcm");expect(w.result).toBeNull();
  w=await f.repo.workspace(candidate,{action:"submit",preparationId:prep,sessionId:id});expect(w.current!.id).toBe(second);expect(w.result).toBeNull();
  f.setNow(3640);w=await f.repo.workspace(candidate,{action:"submit",preparationId:prep,sessionId:second});expect(w.result?.session).toMatchObject({status:"submitted",total:20,points:0});expect(w.recent).toHaveLength(2);
  expect(f.calls.some(c=>/candidate_programs|candidate_program_session_states|candidate_diagnostics|candidate_timed_practice/.test(c.text))).toBe(false);
 });
 it("draft or wrong track cannot start, wrong prep and unknown session fail closed",async()=>{
  for(const f of [fixture("external-classic",false),fixture("external-spv")]){
   expect((await f.repo.workspace(candidate)).subjects).toEqual([]);
   await expect(f.repo.workspace(candidate,{action:"start",preparationId:prep,subjectId:draft.id,version:1,partId:"maths-qcm"})).rejects.toMatchObject({status:404});expect(f.sessions).toHaveLength(0);
  }
  const f=fixture();await expect(f.repo.workspace(candidate,{action:"submit",preparationId:other,sessionId:other})).rejects.toMatchObject({status:404});
  await expect(f.repo.workspace(candidate,{action:"submit",preparationId:prep,sessionId:other})).rejects.toMatchObject({status:404});
 });
});

it("SPV published scope supports its specialist part; rejects maths and other-track content",async()=>{
 const spv=syntheticDraft("external-spv"),f=fixture("external-spv",true,spv);
 const base={action:"start" as const,preparationId:prep,subjectId:spv.id,version:1};
 await expect(f.repo.workspace(candidate,{...base,partId:"maths-qcm"})).rejects.toMatchObject({status:404});
 await expect(f.repo.workspace(candidate,{...base,subjectId:draft.id,partId:"spv-competencies-qcm"})).rejects.toMatchObject({status:404});
 let w=await f.repo.workspace(candidate,{...base,partId:"spv-competencies-qcm"});
 expect(w.current?.part.questions).toHaveLength(50);expect(w.current?.part.id).toBe("spv-competencies-qcm");
 const id=w.current!.id;w=await f.repo.workspace(candidate,{action:"answer",preparationId:prep,sessionId:id,questionId:"S01",selectedOptionIds:["A","C"]});
 expect(w.current?.answers.S01).toEqual(["A","C"]);expect(JSON.stringify(w)).not.toMatch(/correctOptionIds|Correction synthétique/);
 f.setNow(10);w=await f.repo.workspace(candidate,{action:"submit",preparationId:prep,sessionId:id});expect(w.result?.session).toMatchObject({partId:"spv-competencies-qcm",points:1,total:50});
 expect((await fixture("external-classic",true,spv).repo.workspace(candidate)).subjects).toEqual([]);
});

for(const track of ["external-classic","external-spv"] as const)it(`beta ${track}: separate registry and sessions, exact source and correction only after closure`,async()=>{
 const subject=syntheticDraft(track),f=fixture(track,true,subject,"beta"),partId=subject.parts[1].id;
 const base={action:"start" as const,preparationId:prep,subjectId:subject.id,version:1,partId};
 const list=await f.repo.workspace(candidate);expect(list.provisional).toBe(true);expect(list.subjects).toHaveLength(1);
 expect(JSON.stringify(list)).not.toMatch(/correctOptionIds|explanation|Référence synthétique/);
 await expect(f.repo.workspace(candidate,{...base,version:2})).rejects.toMatchObject({status:404});
 let w=await f.repo.workspace(candidate,base);const id=w.current!.id,q=w.current!.part.questions[0].id;expect(w.current!.remainingSeconds).toBe(3600);
 const startQuery=f.calls.find(c=>c.text.startsWith("insert into"))!;expect(startQuery.text).toContain("candidate_beta_mock_sessions");expect(f.calls.some(c=>c.text.includes("active_content_beta_releases"))).toBe(true);
 expect(JSON.stringify(w)).not.toMatch(/correctOptionIds|explanation|Référence synthétique/);
 f.setNow(88);w=await f.repo.workspace(candidate,{action:"answer",preparationId:prep,sessionId:id,questionId:q,selectedOptionIds:["C","A"]});expect(w.current?.answers[q]).toEqual(["A","C"]);expect(w.current?.remainingSeconds).toBe(3512);
 f.withdraw();w=await f.repo.workspace(candidate);expect(w.subjects).toEqual([]);expect(w.current?.id).toBe(id);
 f.setNow(3601);w=await f.repo.workspace(candidate);expect(w.current).toBeNull();expect(w.result?.session).toMatchObject({status:"expired",finishedAt:at(3600),points:1});expect(w.result?.sources).toHaveLength(subject.sources.length);
 expect(f.calls.some(c=>c.text.includes("beta_mock_release_history"))).toBe(true);
 await expect(f.repo.workspace(candidate,base)).rejects.toMatchObject({status:404});
 expect(f.calls.some(c=>c.text.includes("app_private.candidate_full_mock_sessions")||c.text.includes("app_private.full_mock_subject_publications")||/candidate_programs|candidate_program_session_states|candidate_diagnostics|candidate_timed_practice/.test(c.text))).toBe(false);
 const normal=fixture(track,false,subject);expect((await normal.repo.workspace(candidate)).subjects).toEqual([]);await expect(normal.repo.workspace(candidate,base)).rejects.toMatchObject({status:404});
});
