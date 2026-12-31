import {readFileSync,existsSync} from "node:fs";
import {describe,it,expect} from "vitest";
describe("private administrative space",()=>{
 it("has no public admin demo route or link, preserves candidate demo and private admin",()=>{
  const home=readFileSync("src/app/page.tsx","utf8"),admin=readFileSync("src/app/admin/editorial-admin-workspace.tsx","utf8");
  expect(home).not.toContain("/demo/admin");expect(admin).not.toContain("/demo/admin");
  expect(existsSync("src/app/demo/admin/page.tsx")).toBe(false);
  expect(home).toContain("/demo/candidat");expect(existsSync("src/app/demo/candidat/page.tsx")).toBe(true);
  expect(existsSync("src/app/admin/page.tsx")).toBe(true);
 });
});
