import {describe,it,expect} from "vitest";
import {candidateSources,safeSourceUrl} from "./content-source";
describe("candidate sources",()=>{
 it("projects only explicitly authorized public fields and preserves original attribution",()=>{
  const s=candidateSources([{title:"Référence",reference:"Article 2",url:"https://example.test/a",issuer:"Institution",verifiedAt:"2026-12-31",type:"official_regulatory",secret:"not public",correctOptionId:"x"},{title:"Original",reference:"Objectif 1",type:"original_content"}]);
  expect(s).toEqual([{title:"Référence",reference:"Article 2",url:"https://example.test/a",issuer:"Institution",verifiedAt:"2026-12-31",type:"official_regulatory"},{title:"Original",reference:"Objectif 1",type:"original_content"}]);
 });
 it("does not render unsafe URLs or invent missing references",()=>{
  for(const u of ["javascript:alert(1)","http://example.test","https://user:pass@example.test","https://example.test/a b","//example.test"])expect(safeSourceUrl(u)).toBeUndefined();
  expect(candidateSources([{title:"",reference:"x"},{title:"Valid",reference:"Page 2",url:"javascript:alert(1)"}])).toEqual([{title:"Valid",reference:"Page 2"}]);
  expect(candidateSources(null)).toEqual([]);
  for(const u of ["https://example.test/doc?skipCopyright=true","https://example.test/doc?skipWatermark=true#page=3","https://example.test/doc?SkipCopyright=1"])expect(safeSourceUrl(u)).toBeUndefined();
  expect(candidateSources([{title:"Référence conservée",reference:"Page 3",url:"https://example.test/doc?skipCopyright=true"}])).toEqual([{title:"Référence conservée",reference:"Page 3"}]);
 });
});
