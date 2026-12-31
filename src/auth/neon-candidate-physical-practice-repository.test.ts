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
