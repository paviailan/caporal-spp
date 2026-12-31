import {describe,it,expect,vi} from "vitest";
import {PHYSICAL_FORMAT,validatePhysicalMeasure,physicalMeasureLabel,validPhysicalDate} from "./physical-practice";
import {createCandidatePhysicalPracticeService,parsePhysicalAction} from "./candidate-physical-practice-service";
const id="11000000-0000-4000-8000-000000000001",date="2026-12-31";
const swim={kind:"swim",performedOn:date,valueA:48,valueB:0};
describe("optional physical preparation",()=>{
  it("uses verified national events without generating a mark",()=>{
    expect(PHYSICAL_FORMAT.events.map(e=>e.kind)).toEqual(["swim","ppa","luc-leger"]);
    expect(PHYSICAL_FORMAT.coefficient).toBe(4);
  });
  it("records raw values with explicit units",()=>{
    expect(physicalMeasureLabel(validatePhysicalMeasure(swim))).toBe("48 s");
    expect(physicalMeasureLabel(validatePhysicalMeasure({...swim,valueA:61}))).toBe("1 min 01 s");
    expect(physicalMeasureLabel(validatePhysicalMeasure({kind:"ppa",performedOn:date,valueA:5,valueB:11}))).toBe("5/5 étapes initiales · 11/15 longueurs finales");
    expect(physicalMeasureLabel(validatePhysicalMeasure({kind:"luc-leger",performedOn:date,valueA:10,valueB:30}))).toBe("Palier 10 + 30 s");
  });
  it("rejects fake dates, fractions, wrong units, impossible PPA combinations and extra fields",()=>{
    for(const d of ["2026-02-29","2026-12-32","31/12/2026","1899-12-31"])expect(validPhysicalDate(d)).toBe(false);
    expect(validPhysicalDate("2028-02-29")).toBe(true);
    for(const m of [{...swim,valueA:9},{...swim,valueA:601},{...swim,valueA:48.2},{...swim,valueA:"48"},{...swim,valueB:1},{...swim,weight:70},{...swim,kind:"ppa",valueA:4,valueB:1},{...swim,kind:"ppa",valueA:5,valueB:16},{...swim,kind:"luc-leger",valueA:11,valueB:60}])expect(()=>validatePhysicalMeasure(m)).toThrow();
  });
  it("permits only intended actions without personal data, scoring or plan mutation",()=>{
    const set={action:"set-enabled",preparationId:id,expectedVersion:1,enabled:true};
    expect(parsePhysicalAction(set)).toEqual(set);
    expect(parsePhysicalAction({action:"record",preparationId:id,measure:swim})).toEqual({action:"record",preparationId:id,measure:swim});
    for(const x of [{...set,weeklyTargetMinutes:60},{...set,expectedVersion:0},{...set,enabled:"true"},{action:"record",preparationId:id,measure:{...swim,score:20}},{action:"record",preparationId:id,measure:{...swim,medical:"x"}},{action:"record",preparationId:"bad",measure:swim}])expect(()=>parsePhysicalAction(x)).toThrow();
  });
  it("authenticates before accepting any action and uses the caller's identity",async()=>{
    const workspace=vi.fn();
    const action={action:"record",preparationId:id,measure:swim};
    const anon=createCandidatePhysicalPracticeService({authenticator:{getAuthenticatedUserId:async()=>null},repository:{workspace}});
    expect((await anon.getWorkspace()).status).toBe(401);expect((await anon.performAction(action)).status).toBe(401);
    expect(workspace).not.toHaveBeenCalled();
    const service=createCandidatePhysicalPracticeService({authenticator:{getAuthenticatedUserId:async()=>id},repository:{workspace}});
    expect((await service.performAction({...action,candidateId:id})).status).toBe(400);
    expect(workspace).not.toHaveBeenCalled();
    workspace.mockResolvedValue({enabled:true});expect((await service.performAction(action)).status).toBe(200);
    expect(workspace).toHaveBeenCalledWith(id,action);
  });
});
