import {describe,it,expect,vi,beforeEach} from "vitest";
const {getService,queue,resolve}=vi.hoisted(()=>({getService:vi.fn(),queue:vi.fn(),resolve:vi.fn()}));
vi.mock("@/auth/feedback-admin-runtime",()=>({getFeedbackAdminService:getService}));
import {GET,POST} from "./route";
const url="https://feedback.test/api/admin/content-reports";
beforeEach(()=>{vi.clearAllMocks();getService.mockResolvedValue({queue,resolve});queue.mockResolvedValue({status:200,body:{data:{entries:[]}}});resolve.mockResolvedValue({status:200,body:{data:{id:"fixture"}}})});
describe("feedback route",()=>{
 it("fails closed when the dedicated database is absent",async()=>{getService.mockRejectedValueOnce(new Error("secret"));const r=await GET(new Request(url));expect(r.status).toBe(503);expect(await r.text()).not.toContain("secret")});
 it("rejects cross-origin and missing origin before reaching service",async()=>{for(const origin of [undefined,"https://foreign.test"]){const r=await POST(new Request(url,{method:"POST",headers:{"content-type":"application/json",...(origin?{origin}:{})},body:"{}"}));expect(r.status).toBe(403)}expect(getService).not.toHaveBeenCalled()});
 it("permits exact same origin JSON and passes body to authorization service",async()=>{const r=await POST(new Request(url,{method:"POST",headers:{"content-type":"application/json",origin:"https://feedback.test"},body:JSON.stringify({action:"resolve",source:"content"})}));expect(r.status).toBe(200);expect(resolve).toHaveBeenCalledWith({action:"resolve",source:"content"})});
});
