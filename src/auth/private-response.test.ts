import { readdirSync,readFileSync } from "node:fs";
import { join } from "node:path";
import { describe,expect,it } from "vitest";
import { privateJson } from "./private-response";

function routes(dir:string):string[]{
 return readdirSync(dir,{withFileTypes:true}).flatMap(item=>{
  const path=join(dir,item.name);
  return item.isDirectory()?routes(path):item.name==="route.ts"?[path]:[];
 });
}
describe("private authenticated API response policy",()=>{
 it.each([200,201,400,401,403,404,409,500])("preserves status %s and body, and overrides public cache directives",async status=>{
  const body={data:{synthetic:true}};
  const response=privateJson(body,{status,headers:{"cache-control":"public, max-age=3600","x-test":"preserved"}});
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("x-test")).toBe("preserved");
  expect(await response.json()).toEqual(body);
 });
 it("requires the private JSON helper in all candidate, practice and editorial route handlers",()=>{
  const paths=["candidate","admin","practice-sessions"].flatMap(group=>routes(join(process.cwd(),"src/app/api",group)));
  expect(paths.length).toBeGreaterThanOrEqual(34);
  for(const path of paths){
   const source=readFileSync(path,"utf8");
   expect(source,path).toContain('import { privateJson } from "@/auth/private-response";');
   expect(source,path).not.toMatch(/\b(?:Next)?Response\.json\s*\(/);
   expect(source,path).toMatch(/\bprivateJson\s*\(/);
  }
 });
});
