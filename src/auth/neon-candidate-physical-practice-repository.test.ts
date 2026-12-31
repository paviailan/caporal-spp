import {describe,it,expect,vi} from "vitest";
import {createNeonCandidatePhysicalPracticeRepository} from "./neon-candidate-physical-practice-repository";
import type {NeonCandidateClient,NeonCandidatePool} from "./neon-candidate-practice-repository";
const candidate="11000000-0000-4000-8000-000000000001",prep="21000000-0000-4000-8000-000000000001";
const date="2026-12-31",swim={kind:"swim" as const,performedOn:date,valueA:48,valueB:0};
function fixture(enabled:boolean){
 const calls:{text:string;values:unknown[]|undefined}[]=[];
 const c:NeonCandidateClient={async query(text,values){
  calls.push({text,values});let rows:Record<string,unknown>[]=[];
  if(text.includes('from auth."user"'))rows=[{id:candidate}];
  else if(text.includes("from app_private.candidate_preparations"))rows=[{id:prep,track:"external-classic",version:2,physical_preparation_enabled:enabled}];
  else if(text.includes("as today"))rows=[{today:date}];
  else if(text.startsWith("update app_private.candidate_preparations"))rows=[{version:3}];
  return {rows,rowCount:rows.length};
 },release:vi.fn()};
 return {repo:createNeonCandidatePhysicalPracticeRepository({connect:async()=>c} as NeonCandidatePool),calls,c};
}
describe("physical practice storage",()=>{
 it("hides retained measurements while disabled and rejects recording",async()=>{
  const f=fixture(false);const result=await f.repo.workspace(candidate);expect(result).toMatchObject({enabled:false,latest:[],recent:[]});
  expect(f.calls.some(c=>c.text.includes("candidate_physical_measurements"))).toBe(false);
  await expect(f.repo.workspace(candidate,{action:"record",preparationId:prep,measure:swim})).rejects.toMatchObject({status:409});
  expect(f.calls.some(c=>c.text.includes("insert into app_private.candidate_physical_measurements"))).toBe(false);
 });
 it("updates only the optional flag with a versioned active scope and no plan change",async()=>{
  const f=fixture(false);
  expect(await f.repo.workspace(candidate,{action:"set-enabled",preparationId:prep,expectedVersion:2,enabled:true})).toMatchObject({enabled:true,version:3});
  const update=f.calls.find(c=>c.text.startsWith("update app_private.candidate_preparations"))!;
  expect(update.values).toEqual([candidate,prep,"external-classic",true,2]);
  expect(update.text).not.toMatch(/weekly_target|target_exam|candidate_program/);
  expect(update.text).toContain("status='active'");
  const stale=fixture(false);await expect(stale.repo.workspace(candidate,{action:"set-enabled",preparationId:prep,expectedVersion:1,enabled:true})).rejects.toMatchObject({status:409});
  expect(stale.calls.some(c=>c.text.startsWith("update "))).toBe(false);
 });
 it("rejects old preparation and future dates before insert",async()=>{
  const f=fixture(true);
  await expect(f.repo.workspace(candidate,{action:"record",preparationId:"other",measure:swim})).rejects.toMatchObject({status:404});
  await expect(f.repo.workspace(candidate,{action:"record",preparationId:prep,measure:{...swim,performedOn:"2027-01-01"}})).rejects.toMatchObject({status:400});
  expect(f.calls.some(c=>c.text.startsWith("insert "))).toBe(false);
 });
 it("records raw measurements with duplicate protection and reads only the active scope",async()=>{
  const f=fixture(true);
  await f.repo.workspace(candidate,{action:"record",preparationId:prep,measure:swim});
  const insert=f.calls.find(c=>c.text.startsWith("insert into app_private.candidate_physical_measurements"))!;
  expect(insert.values).toEqual([candidate,prep,"external-classic","swim",date,48,0]);
  expect(insert.text).toContain("on conflict");
  const reads=f.calls.filter(c=>c.text.includes("from app_private.candidate_physical_measurements"));
  expect(reads).toHaveLength(2);for(const r of reads)expect(r.values).toEqual([candidate,prep,"external-classic"]);
  expect(f.c.release).toHaveBeenCalledOnce();
 });
});

describe("physical agenda storage",()=>{
 const slotId="25000000-0000-4000-8000-000000000001";
 const slot={category:"swim" as const,scheduledOn:date,durationMinutes:30};
 const raw={slot_id:slotId,version:1,category:"swim",scheduled_on:date,duration_minutes:30,status:"planned",recorded_at:"2026-12-31T09:00:00Z"};
 const create={action:"agenda-create" as const,preparationId:prep,expectedVersion:2,slot};
 const edit={action:"agenda-edit" as const,preparationId:prep,expectedVersion:2,slotId,expectedSlotVersion:1,slot:{...slot,durationMinutes:35}};
 function agendaFixture(enabled:boolean,existing:Record<string,unknown>[]=[]){
  const calls:{text:string;values:unknown[]|undefined}[]=[];
  const c:NeonCandidateClient={async query(text,values){
   calls.push({text,values});
   let rows:Record<string,unknown>[]=[];
   if(text.includes('from auth."user"'))rows=[{id:candidate}];
   else if(text.includes("from app_private.candidate_preparations"))rows=[{id:prep,track:"external-classic",version:2,physical_preparation_enabled:enabled}];
   else if(text.includes("as today"))rows=[{today:date}];
   else if(text.includes("from app_private.candidate_physical_agenda_revisions")){
    expect(values?.slice(0,3)).toEqual([candidate,prep,"external-classic"]);
    if(text.includes("slot_id=$4"))rows=existing.filter(r=>r.slot_id===values?.[3]).sort((a,b)=>Number(b.version)-Number(a.version)).slice(0,1);
    else if(text.startsWith("with latest"))rows=existing.filter(r=>!existing.some(other=>other.slot_id===r.slot_id&&Number(other.version)>Number(r.version))).filter(r=>!text.includes("where status='planned'")||r.status==="planned");
    else rows=[...existing];
   }else if(text.startsWith("insert into app_private.candidate_physical_agenda_revisions")){
    expect(values?.slice(0,3)).toEqual([candidate,prep,"external-classic"]);
    existing.push({slot_id:values?.[3],version:values?.[4],category:values?.[5],scheduled_on:values?.[6],duration_minutes:values?.[7],status:values?.[8],recorded_at:"2026-12-31T10:00:00Z"});
   }
   return {rows,rowCount:rows.length};
  },release:vi.fn()};
  return {repo:createNeonCandidatePhysicalPracticeRepository({connect:async()=>c} as NeonCandidatePool),calls,existing};
 }
 it("hides agenda/history and rejects all agenda actions when disabled",async()=>{
  const f=agendaFixture(false,[raw]);
  expect(await f.repo.workspace(candidate)).toMatchObject({agenda:[],agendaHistory:[]});
  for(const action of [create,edit,{action:"agenda-status" as const,preparationId:prep,expectedVersion:2,slotId,expectedSlotVersion:1,status:"cancelled" as const}])await expect(f.repo.workspace(candidate,action)).rejects.toMatchObject({status:409});
  expect(f.calls.some(c=>c.text.includes("candidate_physical_agenda_revisions"))).toBe(false);
 });
 it("creates an isolated slot, then appends edits and completion without modifying written preparation",async()=>{
  const f=agendaFixture(true);
  const added=await f.repo.workspace(candidate,create);
  expect(added.agenda[0]).toMatchObject({...slot,version:1,status:"planned"});
  const id=added.agenda[0].slotId;
  const revised=await f.repo.workspace(candidate,{...edit,slotId:id});
  expect(revised.agenda[0]).toMatchObject({slotId:id,version:2,durationMinutes:35,status:"planned"});
  expect(revised.agendaHistory).toHaveLength(2);
  expect(revised.agendaHistory.find(s=>s.version===1)?.durationMinutes).toBe(30);
  const closed=await f.repo.workspace(candidate,{action:"agenda-status",preparationId:prep,expectedVersion:2,slotId:id,expectedSlotVersion:2,status:"completed"});
  expect(closed.agenda[0]).toMatchObject({version:3,status:"completed",durationMinutes:35});
  expect(closed.agendaHistory).toHaveLength(3);
  expect(f.calls.filter(c=>c.text.startsWith("insert into app_private.candidate_physical_agenda_revisions"))).toHaveLength(3);
  expect(f.calls.some(c=>/update app_private.candidate_preparations|candidate_program|qcm_sessions|diagnostic_sessions/.test(c.text))).toBe(false);
 });
 it("rejects foreign scopes, stale settings/versions, duplicates, wrong dates and future completion",async()=>{
  const f=agendaFixture(true,[raw]);
  for(const a of [{...create,expectedVersion:1},{...create,preparationId:"other"},{...create},{...edit,expectedSlotVersion:2},{...edit,slotId:"26000000-0000-4000-8000-000000000001"},{...create,slot:{...slot,scheduledOn:"2027-07-01"}}])await expect(f.repo.workspace(candidate,a)).rejects.toBeDefined();
  expect(f.existing).toHaveLength(1);
  const future=agendaFixture(true,[{...raw,scheduled_on:"2027-01-01"}]);
  await expect(future.repo.workspace(candidate,{action:"agenda-status",preparationId:prep,expectedVersion:2,slotId,expectedSlotVersion:1,status:"completed"})).rejects.toMatchObject({status:400});
  expect(future.existing).toHaveLength(1);
  const cancelled=await future.repo.workspace(candidate,{action:"agenda-status",preparationId:prep,expectedVersion:2,slotId,expectedSlotVersion:1,status:"cancelled"});
  expect(cancelled.agenda[0]).toMatchObject({version:2,status:"cancelled"});
  await expect(future.repo.workspace(candidate,{...edit,expectedSlotVersion:2})).rejects.toMatchObject({status:409});
 });
});
