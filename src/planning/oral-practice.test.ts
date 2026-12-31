import {describe,it,expect,vi} from "vitest";
import {createOralSession,oralView,oralDeadline,endOralPresentation,expireOralSession,submitOralSession,validateOralAssessment,oralTopics,createCandidateOralPreparationPolicy,isOralTopicId,oralPracticeHref} from "./oral-practice";
import {createCandidateOralPracticeService,parseOralAction} from "./candidate-oral-practice-service";
const id="11000000-0000-4000-8000-000000000001";
const start="2026-12-31T09:00:00.000Z";
const at=(seconds:number)=>new Date(Date.parse(start)+seconds*1000).toISOString();
const make=()=>createOralSession(id,"external-classic","motivation",start);
const assessment={presentation:"work-on",motivation:"developing",aptitude:"comfortable",environment:"work-on"};
describe("guided oral practice",()=>{
  it("uses original track-appropriate topics and fixed 15/5 minute format",()=>{
    const s=make();expect(s.topic.prompts).toHaveLength(4);expect(oralTopics("external-spv")[0].prompts[1]).not.toBe(s.topic.prompts[1]);
    expect(oralView(s,start)).toMatchObject({phase:"presentation",remainingSeconds:900,phaseRemainingSeconds:300});
    expect(oralView(s,at(300))).toMatchObject({phase:"interview",remainingSeconds:600,phaseRemainingSeconds:600});
    expect(oralDeadline(s)).toBe(at(900));
  });
  it("ends the presentation early without resetting the total timer",()=>{
    const s=endOralPresentation(make(),at(120));
    expect(s.presentationFinishedAt).toBe(at(120));
    expect(oralView(s,at(121))).toMatchObject({phase:"interview",remainingSeconds:779,phaseRemainingSeconds:779});
    expect(endOralPresentation(s,at(200))).toBe(s);
    expect(endOralPresentation(make(),at(300)).presentationFinishedAt).toBeNull();
  });
  it("closes at the server deadline even if later loaded, or on early submission",()=>{
    expect(expireOralSession(make(),at(899)).status).toBe("in-progress");
    const expired=expireOralSession(make(),at(1000));expect(expired).toMatchObject({status:"expired",finishedAt:at(900)});
    expect(oralView(expired,at(1000))).toMatchObject({phase:"closed",remainingSeconds:0});
    expect(submitOralSession(make(),at(500))).toMatchObject({status:"submitted",finishedAt:at(500)});
    expect(submitOralSession(expired,at(1200))).toBe(expired);
  });
  it("allows only four declared levels, not user text, scores, audio or timing",()=>{
    expect(validateOralAssessment(assessment)).toEqual(assessment);
    for(const a of [{...assessment,feedback:"text"},{...assessment,aptitude:3},{...assessment,presentation:["work-on"]},{presentation:"work-on"}])expect(()=>validateOralAssessment(a)).toThrow();
    expect(parseOralAction({action:"assess",sessionId:id,assessment})).toEqual({action:"assess",sessionId:id,assessment});
    for(const request of [{action:"start",topicId:"motivation",candidateId:id},{action:"start",topicId:"fake"},{action:"submit",sessionId:id,finishedAt:start},{action:"assess",sessionId:id,assessment,audio:"data"}])expect(()=>parseOralAction(request)).toThrow();
  });
  it("authenticates and never passes supplied identity to storage",async()=>{
    const workspace=vi.fn();
    const anonymous=createCandidateOralPracticeService({authenticator:{getAuthenticatedUserId:async()=>null},repository:{workspace}});
    expect((await anonymous.getWorkspace()).status).toBe(401);expect((await anonymous.performAction({action:"start",topicId:"motivation"})).status).toBe(401);
    expect(workspace).not.toHaveBeenCalled();
    const service=createCandidateOralPracticeService({authenticator:{getAuthenticatedUserId:async()=>id},repository:{workspace}});
    expect((await service.performAction({action:"start",topicId:"motivation",candidateId:id})).status).toBe(400);
    expect(workspace).not.toHaveBeenCalled();
    workspace.mockResolvedValue({current:null});expect((await service.performAction({action:"start",topicId:"motivation"})).status).toBe(200);
    expect(workspace).toHaveBeenCalledWith(id,{action:"start",topicId:"motivation"});
  });
});

describe("candidate oral planning and links",()=>{
  it("anchors sessions to the final actual study week, including a partial first week and Monday exam",()=>{
    const p=createCandidateOralPreparationPolicy("external-classic","2026-12-31","2027-02-08");
    expect(p.firstWeekNumber).toBe(2); // 6 study weeks: 2,4,6; week 7 is exam only
    expect(p.cadenceWeeks).toBe(2);expect(p.durationMinutes).toBe(20);
    expect(p.topics).toEqual(oralTopics("external-classic").map(({id,title})=>({id,title})));
    expect(createCandidateOralPreparationPolicy("external-spv","2026-12-31","2027-01-01").firstWeekNumber).toBe(1);
    expect(createCandidateOralPreparationPolicy("external-spv","2026-12-31","2027-01-04").firstWeekNumber).toBe(1);
    expect(createCandidateOralPreparationPolicy("external-spv","2026-12-31","2027-01-05").firstWeekNumber).toBe(2);
    expect(()=>createCandidateOralPreparationPolicy("external-spv","2026-12-31","2026-12-31")).toThrow();
    expect(()=>createCandidateOralPreparationPolicy("external-spv","2026-12-31","2027-02-30")).toThrow();
  });
  it("uses only known theme IDs for links, never turning a query into an automatic action",()=>{
    for(const topic of oralTopics("external-spv")){
      expect(isOralTopicId(topic.id)).toBe(true);
      expect(oralPracticeHref(topic.id)).toBe("/candidat/oral?theme="+topic.id);
    }
    for(const invalid of [undefined,null,["motivation"],"https://other.invalid","environment&action=start","unknown"]){
      expect(isOralTopicId(invalid)).toBe(false);expect(oralPracticeHref(invalid)).toBe("/candidat/oral");
    }
  });
});
