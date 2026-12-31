import {describe,it,expect,vi} from "vitest";
import {createNeonLessonRepository} from "./neon-lesson-repository";
import type {NeonCandidateClient,NeonCandidatePool} from "./neon-candidate-practice-repository";
import {readingLessonDrafts} from "../content/reading-lesson-drafts";
import {parseLessonMutation} from "../planning/candidate-lesson-service";
import {authorizeEditorialAction} from "../planning/editorial-authorization";
const author="11000000-0000-4000-8000-000000000001",old="21000000-0000-4000-8000-000000000001",newId="21000000-0000-4000-8000-000000000002";
const base=readingLessonDrafts[0],content={...base.content,summary:base.content.summary+" Exemple corrigé."};
const action={action:"create-version" as const,track:base.track,domainId:base.domainId,chapterId:base.chapterId,expectedBaseId:old,content};
function fixture(options:{roles?:string[];first?:boolean;latestId?:string;latestAuthor?:string}={}){
 const calls:{text:string;values:unknown[]|undefined}[]=[];
 const row={id:options.latestId??old,track_id:base.track,domain_id:base.domainId,chapter_id:base.chapterId,version:options.latestId===newId?2:1,content:base.content,status:"draft",created_by:options.latestAuthor??null,published_at:null};
 const client:NeonCandidateClient={async query(text,values){
   calls.push({text,values});let rows:Record<string,unknown>[]=[];
   if(text.includes("from app_private.user_roles"))rows=(options.roles??["editor"]).map(role=>({role}));
   else if(text.includes("from app_private.pedagogical_chapters"))rows=[{id:base.chapterId}];
   else if(text.includes("order by version desc limit 1 for update"))rows=options.first?[]:[row];
   else if(text.includes("where id=$1::uuid")&&text.includes("lesson_versions"))rows=[row];
   else if(text.includes("as today"))rows=[{today:"2026-12-31"}];
   else if(text.includes("insert into app_private.lesson_versions"))rows=[{id:newId,version:options.first?1:2}];
   return {rows,rowCount:rows.length};
 },release:vi.fn()};
 return {calls,repo:createNeonLessonRepository({connect:async()=>client} as NeonCandidatePool),client};
}
describe("lesson authoring",()=>{
 it("creates N+1 under chapter lock using the authenticated actor and explicit base, without changing history or copying reviews",async()=>{
  const f=fixture();expect(await f.repo.mutate(author,action)).toEqual({id:newId,version:2});
  const lock=f.calls.findIndex(x=>x.text.includes("pedagogical_chapters")&&x.text.includes("for update"));
  const latest=f.calls.findIndex(x=>x.text.includes("order by version desc limit 1 for update"));
  const insert=f.calls.findIndex(x=>x.text.includes("insert into app_private.lesson_versions"));
  expect(lock).toBeGreaterThan(0);expect(latest).toBeGreaterThan(lock);expect(insert).toBeGreaterThan(latest);
  expect(f.calls[insert].values).toEqual([base.track,base.domainId,base.chapterId,2,JSON.stringify(content),author,old]);
  expect(f.calls.some(x=>x.text.startsWith("update app_private.lesson_versions")||x.text.includes("insert into app_private.lesson_reviews"))).toBe(false);
  expect(f.client.release).toHaveBeenCalledOnce();
 });
 it("allows a first version only with an explicitly null baseline",async()=>{
  const f=fixture({first:true});expect(await f.repo.mutate(author,{...action,expectedBaseId:null})).toEqual({id:newId,version:1});
  expect(f.calls.find(x=>x.text.includes("insert into app_private.lesson_versions"))?.values?.at(-1)).toBeNull();
  const stale=fixture({first:true});await expect(stale.repo.mutate(author,action)).rejects.toMatchObject({status:409});
 });
 it("rejects stale bases, same content, future dates, incorrect scope and unauthorized role",async()=>{
  const stale=fixture({latestId:newId});await expect(stale.repo.mutate(author,action)).rejects.toMatchObject({status:409});
  const identical=fixture();await expect(identical.repo.mutate(author,{...action,content:base.content})).rejects.toMatchObject({status:409});
  const future=fixture();await expect(future.repo.mutate(author,{...action,content:{...content,verifiedAt:"2027-01-01"}})).rejects.toMatchObject({status:400});
  const scope=fixture();await expect(scope.repo.mutate(author,{...action,domainId:"spv-fire"})).rejects.toMatchObject({status:400});
  for(const roles of [["candidate"],["expert_validator"]]){
   const f=fixture({roles});await expect(f.repo.mutate(author,action)).rejects.toMatchObject({status:403});
   expect(f.calls.some(x=>x.text.includes("insert into app_private.lesson_versions"))).toBe(false);
  }
  for(const f of [stale,identical,future,scope])expect(f.calls.some(x=>x.text.includes("insert into app_private.lesson_versions"))).toBe(false);
 });
 it("disallows review/publish of historical drafts, and self review of the latest",async()=>{
  const review={action:"review" as const,id:old,track:base.track,chapterId:base.chapterId,stage:"source" as const,decision:"approved" as const,comment:null};
  const stale=fixture({latestId:newId});await expect(stale.repo.mutate(author,review)).rejects.toMatchObject({status:409});
  const own=fixture({latestId:newId,latestAuthor:author});await expect(own.repo.mutate(author,{...review,id:newId})).rejects.toMatchObject({status:409});
  const publisher=fixture({roles:["admin"],latestId:newId});await expect(publisher.repo.mutate(author,{action:"publish",id:old,track:base.track,chapterId:base.chapterId})).rejects.toMatchObject({status:409});
 });
 it("accepts only validated fields, cannot spoof author/version/status and only author roles are enabled",async()=>{
  expect(parseLessonMutation(action)).toEqual(action);
  expect(parseLessonMutation({...action,expectedBaseId:null})).toEqual({...action,expectedBaseId:null});
  for(const bad of [{...action,authorId:author},{...action,version:99},{...action,status:"published"},{...action,expectedBaseId:"bad"},{...action,content:{...content,sources:[]}},{...action,content:{...content,objectiveIds:["MATH-01-OBJ-01"]}}])expect(()=>parseLessonMutation(bad)).toThrow();
  for(const role of ["editor","admin"])await expect(authorizeEditorialAction({repository:{getRolesForUser:async()=>[role]},authenticatedUserId:author,action:"lessons.author"})).resolves.toBeTruthy();
  await expect(authorizeEditorialAction({repository:{getRolesForUser:async()=>["expert_validator"]},authenticatedUserId:author,action:"lessons.author"})).rejects.toThrow();
 });
});
