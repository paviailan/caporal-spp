import { describe, expect, it } from "vitest";
import { buildDraftImport } from "./draft-import";
import { spvSapDrafts } from "../content/spv-sap-drafts";
import { spvOperationalDrafts } from "../content/spv-operational-drafts";
import { spvAdministrationDrafts } from "../content/spv-administration-drafts";
describe("draft import",()=>{
  it("generates first versions, correct answer links and source metadata, with no overwrite",()=>{
    const pack=[...spvSapDrafts,...spvAdministrationDrafts,...spvOperationalDrafts];
    const query=buildDraftImport(pack);
    const rows=JSON.parse(query.values[0]);
    expect(rows).toHaveLength(82);
    expect(query.text).toContain("on conflict (stable_key) do nothing");
    expect(query.text).toContain("'draft',1");
    expect(query.text).not.toContain("update app_private.");
    expect(query.text).not.toContain("editorial_reviews");
    expect(query.text).not.toContain(pack[0].versions[0].prompt);
    for(const [i,row] of rows.entries()){
      const version=pack[i].versions[0];
      expect(row.stable_key).toBe(pack[i].id);
      expect(row.options.find((o:{id:string})=>o.id===row.correct_option_id).text).toBe(version.options.find(o=>o.id===version.correctOptionId)!.text);
      expect(row.sources[0].reference).toBe(version.sources[0].reference);
    }
  });
  it("rejects duplicated, reviewed or published records rather than silently importing them",()=>{
    const question=spvSapDrafts[0];
    expect(()=>buildDraftImport([question,question])).toThrow("Duplicate draft stable key");
    expect(()=>buildDraftImport([{...question,status:"published"}])).toThrow();
    expect(()=>buildDraftImport([{...question,reviews:[{stage:"source",decision:"approved",reviewerId:"reviewer",reviewedAt:"2026-12-31"}]}])).toThrow("Import restricted");
  });
});
