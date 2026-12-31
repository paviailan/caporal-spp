import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listQuestions: vi.fn() }));
vi.mock("@/auth/neon-editorial-admin-service", () => ({
  neonEditorialAdminService: { listQuestions: mocks.listQuestions }
}));

import { GET } from "./route";

describe("GET editorial questions route", () => {
  beforeEach(() => mocks.listQuestions.mockReset());

  it("forwards queue filters", async () => {
    mocks.listQuestions.mockResolvedValue({ status: 200, body: { data: { items: [], total: 0, limit: 10, offset: 0 } } });
    const response = await GET(new Request("https://example.test/api/admin/questions?status=source-check&track=external-spv&limit=10"));
    expect(mocks.listQuestions).toHaveBeenCalledWith({ status: "source-check", track: "external-spv",domainId:undefined,chapterId:undefined,objectiveId:undefined,order:undefined,unpublishedOnly:undefined, limit: "10", offset: undefined });
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
  it("forwards the hierarchy, priority and coverage-gap controls without interpreting them in the route",async()=>{
    mocks.listQuestions.mockResolvedValue({status:200,body:{data:{items:[],total:0}}});
    const response=await GET(new Request("https://example.test/api/admin/questions?track=external-spv&domainId=spv-sap&chapterId=SPV-SAP-01&objectiveId=SPV-SAP-01-OBJ-01&order=coverage&unpublishedOnly=true&limit=1&offset=2"));
    expect(mocks.listQuestions).toHaveBeenCalledWith({status:undefined,track:"external-spv",domainId:"spv-sap",chapterId:"SPV-SAP-01",objectiveId:"SPV-SAP-01-OBJ-01",order:"coverage",unpublishedOnly:"true",limit:"1",offset:"2"});
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  });
});
