import {describe,it,expect,vi} from "vitest";
import {createNeonLessonRepository} from "./neon-lesson-repository";
import type {NeonCandidateClient,NeonCandidatePool} from "./neon-candidate-practice-repository";
import {readingLessonDrafts} from "../content/reading-lesson-drafts";
const user="11000000-0000-4000-8000-000000000001", lesson="21000000-0000-4000-8000-000000000001";
const d=readingLessonDrafts[0];
function fixture(options:{roles?:string[];published?:boolean;reviewed?:boolean;author?:string}={}){
 const calls:{text:string;values:unknown[]|undefined}[]=[];
 const row={id:lesson,track_id:d.track,domain_id:d.domainId,chapter_id:d.chapterId,content:d.content,version:1,status:options.published?"published":"draft",created_by:options.author??null,published_at:options.published?"2026-12-31T10:00:00.000Z":null};
 const c:NeonCandidateClient={async query(text,values){
  calls.push({text,values});let rows:Record<string,unknown>[]=[];
  if(text.includes('from auth."user"'))rows=[{id:user}];
  else if(text.includes("from app_private.candidate_preparations"))rows=[{id:"prep",track:"external-classic"}];
  else if(text.includes("from app_private.user_roles"))rows=(options.roles??["candidate"]).map(role=>({role}));
  else if(text.includes("from app_private.pedagogical_chapters"))rows=[{id:"TEXT-01"}];
  else if(text.includes("from app_private.lesson_reviews"))rows=options.reviewed?[{stage:"source",decision:"approved",comment:null,reviewed_at:"2026-12-31T09:00:00Z"},{stage:"pedagogical",decision:"approved",comment:null,reviewed_at:"2026-12-31T09:01:00Z"}]:[];
  else if(text.includes("from app_private.lesson_versions")){
    if(text.includes("group by chapter_id"))rows=[{chapter_id:"TEXT-01",drafts:1,published:false}];
    else if(text.includes("where id=$1::uuid"))rows=[row];
    else if(text.includes("where track_id=$1 and chapter_id=$2 and status='published'"))rows=options.published?[row]:[];
    else if(text.includes("select chapter_id from"))rows=options.published?[{chapter_id:"TEXT-01"}]:[];
    else if(text.includes("order by version desc"))rows=[row];
  }
  return {rows,rowCount:rows.length};
 },release:vi.fn()};
 return {repo:createNeonLessonRepository({connect:async()=>c} as NeonCandidatePool),calls,c};
}
describe("lesson repository",()=>{
 it("reads only published content for the authenticated active track and refuses other chapters",async()=>{
  const f=fixture();const w=await f.repo.candidateWorkspace(user,"TEXT-01");expect(w.selected?.lesson).toBeNull();
  const reads=f.calls.filter(c=>c.text.includes("from app_private.lesson_versions"));expect(reads.every(r=>r.text.includes("status='published'")&&r.values?.[0]==="external-classic")).toBe(true);
  await expect(f.repo.candidateWorkspace(user,"SPV-INC-01")).rejects.toMatchObject({status:404});
  const p=fixture({published:true});const detail=await p.repo.candidateWorkspace(user,"TEXT-01");expect(detail.selected?.lesson?.content).toEqual(d.content);
  expect(JSON.stringify(detail)).not.toMatch(/created_by|reviews|canPublish/);
 });
 it("prevents ordinary candidates from reading editorial drafts",async()=>{
  const f=fixture();await expect(f.repo.adminWorkspace(user,"external-classic","TEXT-01")).rejects.toMatchObject({status:403});
  expect(f.calls.some(c=>c.text.includes("from app_private.lesson_versions"))).toBe(false);
 });
 it("gives editors a draft and only permitted review buttons",async()=>{
  const f=fixture({roles:["candidate","editor"]});const w=await f.repo.adminWorkspace(user,"external-classic","TEXT-01");
  expect(w.selected?.versions[0]).toMatchObject({status:"draft",canReview:["source","pedagogical"],canPublish:false});
  expect(w.chapters.find(c=>c.chapterId==="TEXT-01")).toMatchObject({available:false,draftCount:1});
 });
 it("prevents publication lacking both reviews and prevents self-review",async()=>{
  const a={action:"publish" as const,id:lesson,track:d.track,chapterId:d.chapterId};
  const f=fixture({roles:["admin"]});await expect(f.repo.mutate(user,a)).rejects.toMatchObject({status:409});
  expect(f.calls.some(c=>c.text.startsWith("update app_private.lesson_versions"))).toBe(false);
  const own=fixture({roles:["editor"],author:user});await expect(own.repo.mutate(user,{...a,action:"review",stage:"source",decision:"approved",comment:null})).rejects.toMatchObject({status:409});
  expect(own.calls.some(c=>c.text.startsWith("insert into app_private.lesson_reviews"))).toBe(false);
 });
});
