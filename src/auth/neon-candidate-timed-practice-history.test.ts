import { describe,it,expect,vi } from "vitest";
import { createNeonCandidateTimedPracticeRepository } from "./neon-candidate-timed-practice-repository";
import type { NeonCandidateClient, NeonCandidatePool } from "./neon-candidate-practice-repository";
import { createCandidateTimedPracticeService } from "../planning/candidate-timed-practice-service";

const candidate="11000000-0000-4000-8000-000000000001";
const prep="21000000-0000-4000-8000-000000000001";
const sid="31000000-0000-4000-8000-000000000001";
const row=(id:string)=>({id,track_id:"external-classic",subject:"reading",status:"submitted",started_at:"2026-12-31T08:00:00.000Z",
  finalized_at:"2026-12-31T08:05:00.000Z",accuracy_percent:"20",correct_answers:"2",scored_questions:"10",invalidated_questions:"0"});
function fixture(responses:Record<string,unknown>[][]) {
  const calls:{text:string;values:unknown[]|undefined}[]=[];
  const client:NeonCandidateClient={
    async query(text,values){
      calls.push({text,values});
      if(text==="begin"||text==="commit"||text==="rollback")return {rows:[],rowCount:0};
      if(text.includes('from auth."user"'))return {rows:[{id:candidate}],rowCount:1};
      if(text.includes("from app_private.candidate_preparations"))return {rows:[{id:prep,track:"external-classic"}],rowCount:1};
      const rows=responses.shift()??[];return {rows,rowCount:rows.length};
    },release:vi.fn()
  };
  return {repo:createNeonCandidateTimedPracticeRepository({connect:async()=>client} as NeonCandidatePool),calls,client};
}
describe("candidate timed practice history",()=>{
  it("uses a closed-scope keyset cursor and returns ten summaries without private versions",async()=>{
    const rows=Array.from({length:11},(_,i)=>row("session-"+i));
    const {repo,calls,client}=fixture([[{id:sid}],rows]);
    const result=await repo.history(candidate,sid);
    expect(result.entries).toHaveLength(10);
    expect(result.nextCursor).toBe("session-9");
    expect(result.entries[0]).toMatchObject({sessionId:"session-0",subject:"reading",scorePercent:20,correctAnswers:2,scoredQuestions:10});
    expect(JSON.stringify(result)).not.toMatch(/snapshot|correctOptionId|explanation|private_versions/);
    const anchor=calls.find(c=>c.text.includes("select id from app_private.candidate_timed_practice"))!;
    expect(anchor.values).toEqual([candidate,prep,"external-classic",sid]);
    const list=calls.find(c=>c.text.includes("order by started_at desc,id desc"))!;
    expect(list.values).toEqual([candidate,prep,"external-classic",sid,11]);
    expect(list.text).toContain("status in ('submitted','expired')");
    expect(list.text).toContain("(started_at,id)<");
    expect(list.text).not.toContain("private_versions");
    expect(client.release).toHaveBeenCalledOnce();
  });
  it("returns empty history and no cursor without touching active session data",async()=>{
    const {repo}=fixture([[]]);expect(await repo.history(candidate)).toEqual({entries:[],nextCursor:null});
  });
  it("rejects foreign/active cursor and detail, with rollback",async()=>{
    const f=fixture([[]]);await expect(f.repo.history(candidate,sid)).rejects.toMatchObject({status:404});
    expect(f.calls.at(-1)?.text).toBe("rollback");
    const g=fixture([[]]);await expect(g.repo.historyDetail(candidate,sid)).rejects.toMatchObject({status:404});
    expect(g.calls.find(c=>c.text.includes("result_snapshot")&&c.text.includes("where candidate_id"))?.values).toEqual([candidate,prep,"external-classic",sid]);
  });
  it("reads only the persisted result without grading or bank access, handles neutralized result",async()=>{
    const result={sessionId:sid,track:"external-classic",status:"submitted",answers:[{questionId:"q",explanation:"historical explanation"}]};
    const f=fixture([[{...row(sid),scored_questions:"0",correct_answers:"0",invalidated_questions:"10",accuracy_percent:"0",result_snapshot:result}]]);
    const detail=await f.repo.historyDetail(candidate,sid);
    expect(detail.entry.scorePercent).toBeNull();
    expect(detail.result).toEqual(result);
    expect(f.calls.some(c=>c.text.includes("app_private.questions")||c.text.startsWith("update "))).toBe(false);
  });
  it("authorizes history before parsing and rejects duplicates and injected scope",async()=>{
    const history=vi.fn(async()=>({entries:[],nextCursor:null}));
    const historyDetail=vi.fn();
    const repository={workspace:vi.fn(),history,historyDetail};
    const anonymous=createCandidateTimedPracticeService({authenticator:{getAuthenticatedUserId:async()=>null},repository});
    expect((await anonymous.getHistory(new URLSearchParams())).status).toBe(401);
    expect(history).not.toHaveBeenCalled();
    const service=createCandidateTimedPracticeService({authenticator:{getAuthenticatedUserId:async()=>candidate},repository});
    for(const query of ["candidateId="+candidate,"cursor="+sid+"&cursor="+sid,"sessionId="+sid+"&cursor="+sid,"sessionId=bad","cursor="])
      expect((await service.getHistory(new URLSearchParams(query))).status).toBe(400);
    expect(history).not.toHaveBeenCalled();
    expect(historyDetail).not.toHaveBeenCalled();
    expect((await service.getHistory(new URLSearchParams("cursor="+sid))).status).toBe(200);
    expect(history).toHaveBeenCalledWith(candidate,sid);
    historyDetail.mockResolvedValue({result:"saved"});
    expect((await service.getHistory(new URLSearchParams("sessionId="+sid))).status).toBe(200);
    expect(historyDetail).toHaveBeenCalledWith(candidate,sid);
  });
});
