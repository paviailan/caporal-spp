import {describe,it,expect,vi} from "vitest";
import {createNeonContentBetaRepository} from "./neon-content-beta-repository";
import type {NeonCandidateClient} from "./neon-candidate-practice-repository";
const actor="11000000-0000-4000-8000-000000000001",question="22000000-0000-4000-8000-000000000001",other="33000000-0000-4000-8000-000000000002";
const choices=Array.from({length:4},(_,i)=>({id:`41000000-0000-4000-8000-00000000000${i+1}`,text:"Synthetic "+i}));
function fixture(visible=true){const calls:{text:string;values:unknown[]|undefined}[]=[];const client:NeonCandidateClient={async query(text,values){calls.push({text,values});let rows:Record<string,unknown>[]=[];if(text.includes('from auth."user"'))rows=[{id:actor}];else if(text.includes('from app_private.candidate_preparations'))rows=[{track:"external-spv"}];else if(text.includes('count(*)::int as n'))rows=[{n:0}];else if(text.includes("b.kind='lesson'"))rows=[];else if(visible&&text.includes("b.kind='question'")){
 const raw={target_key:question,version:1,chapter_id:"synthetic",domain_id:"synthetic",title:"Synthetic",prompt:"Synthetic question",options:choices};
 if(text.includes('v.correct_option_id'))rows=[{...raw,correct_option_id:choices[0].id,explanation:"Synthetic correction",sources:[{title:"Source",reference:"Section",url:"https://example.test/"}]}];else rows=[raw];
 }return {rows,rowCount:rows.length}},release:vi.fn()};return {repo:createNeonContentBetaRepository({connect:async()=>client}),calls};}
describe("provisional candidate content repository",()=>{
 it("lists metadata and delivers only question/options from an authenticated released version",async()=>{
  const f=fixture(),w=await f.repo.workspace(actor);expect(w.track).toBe("external-spv");expect(w.questions[0]).toMatchObject({id:question,version:1});expect(JSON.stringify(w)).not.toMatch(/correct_option|explanation|options|sources/);
  const detail=await f.repo.detail(actor,{kind:"question",id:question,version:1});expect(detail).toEqual({kind:"question",id:question,version:1,chapterId:"synthetic",prompt:"Synthetic question",options:choices});
  const lookup=f.calls.find(c=>c.text.includes('as options')&&c.text.includes("b.kind='question'"))!;expect(lookup.values).toEqual(["external-spv",question,1]);expect(lookup.text).toContain('active_content_beta_releases');expect(lookup.text).not.toMatch(/v.correct_option_id|v.explanation|question_sources/);
 });
 it("exposes answer and sources after an exact option; never records attempts",async()=>{
  const f=fixture();expect(await f.repo.answer(actor,question,1,choices[0].id)).toEqual({correct:true,correctOptionId:choices[0].id,explanation:"Synthetic correction",sources:[{title:"Source",reference:"Section",url:"https://example.test/"}]});expect((await f.repo.answer(actor,question,1,choices[1].id)).correct).toBe(false);await expect(f.repo.answer(actor,question,1,other)).rejects.toMatchObject({status:400});expect(f.calls.some(c=>/\b(insert|update|delete)\b/i.test(c.text))).toBe(false);
 });
 it("refuses unavailable or foreign-track IDs and versions for both detail and answer",async()=>{
  const f=fixture(false);await expect(f.repo.detail(actor,{kind:"question",id:other,version:2})).rejects.toMatchObject({status:404});await expect(f.repo.answer(actor,other,2,choices[0].id)).rejects.toMatchObject({status:404});await expect(f.repo.detail(actor,{kind:"lesson",id:other,version:2})).rejects.toMatchObject({status:404});expect(f.calls.filter(c=>c.text.includes("b.target_key=$2")).every(c=>JSON.stringify(c.values)===JSON.stringify(["external-spv",other,2]))).toBe(true);
 });
});
