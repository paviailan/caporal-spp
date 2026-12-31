import {describe,it,expect,vi} from "vitest";
import {parseBetaAnswer,parseBetaKey} from "./content-beta";
import {createContentBetaService} from "./content-beta-service";
const id="11000000-0000-4000-8000-000000000001", option="22000000-0000-4000-8000-000000000001";
describe("provisional content contract",()=>{
 it("accepts only exact UUID and version query, empty catalogue",()=>{
  expect(parseBetaKey(new URLSearchParams())).toBeNull();
  expect(parseBetaKey(new URLSearchParams(`kind=lesson&id=${id}&version=2`))).toEqual({kind:"lesson",id,version:2});
  for(const raw of [`kind=question&id=${id}&version=1&track=external-spv`,`kind=question&id=${id}&version=0`,`kind=mock&id=${id}&version=1`,`kind=question&id=${id}&version=1&version=2`,`kind=question&id=bad&version=1`])expect(()=>parseBetaKey(new URLSearchParams(raw))).toThrow();
 });
 it("rejects injected data and unverifiable answer",()=>{
  expect(parseBetaAnswer({id,version:1,selectedOptionId:option})).toEqual({id,version:1,selectedOptionId:option});
  for(const raw of [{id,version:1,selectedOptionId:option,track:"external-spv"},{id,version:1,selectedOptionId:"A"},{id,version:1,selectedOptionId:option,correct:true},{id,version:-1,selectedOptionId:option}])expect(()=>parseBetaAnswer(raw)).toThrow();
 });
 it("authenticates before parsing or calling repository",async()=>{
  const repository={workspace:vi.fn(async()=>({track:"external-classic" as const,lessons:[],questions:[],mockCount:0})),detail:vi.fn(),answer:vi.fn()};
  const a=createContentBetaService({authenticator:{getAuthenticatedUserId:async()=>null},repository});expect((await a.read(new URLSearchParams())).status).toBe(401);expect((await a.answer({id,version:1,selectedOptionId:option})).status).toBe(401);expect(repository.workspace).not.toHaveBeenCalled();expect(repository.answer).not.toHaveBeenCalled();
  const b=createContentBetaService({authenticator:{getAuthenticatedUserId:async()=>id},repository});expect((await b.read(new URLSearchParams())).status).toBe(200);expect(repository.workspace).toHaveBeenCalledWith(id);expect((await b.answer({id,version:1,selectedOptionId:"A"})).status).toBe(400);
 });
});
