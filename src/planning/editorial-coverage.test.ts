import { describe,expect,it } from "vitest";
import { buildEditorialCoverage } from "./editorial-coverage";
describe("editorial objective coverage",()=>{
  it("counts distinct objectives, includes uncovered chapters, and ignores wrong tracks/unknown objectives",()=>{
    const [spv]=buildEditorialCoverage(["external-spv"],[
      {track:"external-spv",objectiveId:"SPV-SAP-01-OBJ-01",published:3,inReview:5},
      {track:"external-spv",objectiveId:"SPV-SAP-01-OBJ-02",published:0,inReview:2},
      {track:"external-spv",objectiveId:"SPV-SAP-02-OBJ-01",published:0,inReview:0},
      {track:"external-classic",objectiveId:"SPV-SAP-03-OBJ-01",published:10,inReview:0},
      {track:"external-spv",objectiveId:"unknown",published:100,inReview:100}
    ]);
    expect(spv).toMatchObject({total:91,published:1,pendingOnly:1,missing:89});
    expect(spv.domains.find(d=>d.id==="spv-sap")).toMatchObject({total:30,published:1,pendingOnly:1,missing:28});
    expect(spv.domains.find(d=>d.id==="spv-fire")).toMatchObject({total:12,published:0,pendingOnly:0,missing:12});
  });
  it("keeps classic and SPV common reading objectives separate",()=>{
    const result=buildEditorialCoverage(["external-classic","external-spv"],[{track:"external-classic",objectiveId:"TEXT-01-OBJ-01",published:1,inReview:0}]);
    expect(result[1].published).toBe(0);
    expect(result[1].total).toBe(91);
  });
});
