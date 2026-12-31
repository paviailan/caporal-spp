import {describe,it,expect,vi} from "vitest";
import {parseContentReport,parseContentResolution} from "./content-report";
import {createContentReportService} from "./content-report-service";
const id="11000000-0000-4000-8000-000000000001",q="22000000-0000-4000-8000-000000000002",body={category:"incorrect",description:"  La référence semble obsolète. "};
describe("version scoped feedback input",()=>{
 it("accepts seven exact kinds, trimming description",()=>{
  const targets=[{kind:"lesson",lessonId:id},{kind:"beta-lesson",contentId:id,version:2},{kind:"beta-question",contentId:id,version:2}, {kind:"timed-question",sessionId:id,questionId:q},{kind:"diagnostic-question",sessionId:id,questionId:q},{kind:"mock-question",sessionId:id,questionId:"S04"},{kind:"beta-mock-question",sessionId:id,questionId:"S04"},{kind:"annale",resourceId:"aura-2025-reading"},{kind:"oral-topic",resourceId:"motivation"},{kind:"physical-format",resourceId:"swim"}];
  for(const t of targets)expect(parseContentReport({...t,...body})).toEqual({...t,category:"incorrect",description:body.description.trim()});
 });
 it("rejects injected ownership, version, title, malformed IDs and missing details",()=>{
  for(const b of [{kind:"lesson",lessonId:id,...body,reporterId:q},{kind:"lesson",lessonId:id,...body,version:99},{kind:"lesson",lessonId:id,...body,title:"fake"},{kind:"mock-question",sessionId:id,questionId:"X01",...body},{kind:"timed-question",sessionId:id,questionId:"S04",...body},{kind:"lesson",lessonId:id,...body,description:"   "},{kind:"oral-topic",resourceId:"https://example.test",...body}])expect(()=>parseContentReport(b)).toThrow();
  expect(()=>parseContentResolution({action:"resolve",reportId:id,resolution:"",resolvedBy:q})).toThrow();
 });
 it("validates authentication before repository calls and ignores no client asserted user",async()=>{
  const repository={submit:vi.fn(async()=>({id,duplicate:false})),own:vi.fn(),queue:vi.fn(),resolve:vi.fn()};const anon=createContentReportService({authenticator:{getAuthenticatedUserId:async()=>null},repository});expect((await anon.submit({kind:"lesson",lessonId:id,...body})).status).toBe(401);expect(repository.submit).not.toHaveBeenCalled();
  const service=createContentReportService({authenticator:{getAuthenticatedUserId:async()=>id},repository});expect((await service.submit({kind:"lesson",lessonId:q,...body})).status).toBe(200);expect(repository.submit).toHaveBeenCalledWith(id,{kind:"lesson",lessonId:q,category:"incorrect",description:body.description.trim()});expect((await service.queue(new URLSearchParams("status=open&status=resolved"))).status).toBe(400);expect(repository.queue).not.toHaveBeenCalled();
 });
});
