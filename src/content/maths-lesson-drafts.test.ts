import {describe,it,expect} from "vitest";
import {mathsLessonDrafts} from "./maths-lesson-drafts";
import {readingLessonDrafts} from "./reading-lesson-drafts";
import {getTrackPedagogicalCatalog} from "../planning/catalog";
import {validateLessonDraft} from "../planning/lessons";

const byId=new Map(mathsLessonDrafts.map(d=>[d.chapterId,d.content]));
const dec=(n:number,digits?:number)=> (digits===undefined?String(n):n.toFixed(digits)).replace(".",",");
const space=(n:number)=>String(n).replace(/\B(?=(\d{3})+(?!\d))/g," ");
const gcd=(a:number,b:number):number=>b===0?Math.abs(a):gcd(b,a%b);
const frac=(a:number,b:number)=>{const g=gcd(a,b);return (a/g)+"/"+(b/g)};
function check(chapter:string,example:string,exercise:string){
 const c=byId.get(chapter)!;expect(c.example.answer).toBe(example);expect(c.exercise.answer).toBe(exercise);
}
describe("original maths lesson collection",()=>{
 it("covers every maths chapter and exact objective IDs, classic track only",()=>{
  const catalog=getTrackPedagogicalCatalog("external-classic");
  const chapters=catalog.domains.filter(d=>d.id.startsWith("math-")).flatMap(d=>d.chapters.map(c=>({domain:d.id,...c})));
  expect(mathsLessonDrafts).toHaveLength(14);
  expect(mathsLessonDrafts.map(d=>d.chapterId)).toEqual(chapters.map(c=>c.id));
  for(const d of mathsLessonDrafts){
   const c=chapters.find(c=>c.id===d.chapterId)!;
   expect(d.track).toBe("external-classic");expect(d.domainId).toBe(c.domain);expect(d.content.objectiveIds).toEqual(c.learningObjectiveIds);
   expect(validateLessonDraft(d)).toEqual(d);
   expect(d.content.sources[0]).toMatchObject({verifiedAt:"2026-12-31",url:"https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000042591994"});
  }
  const combined=[...readingLessonDrafts,...mathsLessonDrafts];
  expect(combined).toHaveLength(24);expect(new Set(combined.map(d=>d.track+":"+d.chapterId+":"+d.version)).size).toBe(24);
 });
 it("independently recomputes arithmetic and fraction answers",()=>{
  check("MATH-01",[18.06,18.6,18.006].sort((a,b)=>a-b).map(n=>dec(n)).join(" < ")+" ; "+Math.round(18.6)+" m.",
   "27,304 = 20 + 7 + 0,3 + 0,004 ; "+dec(Math.max(27.304,27.34))+" est plus grand ; "+Math.round(27.304)+" m.");
  check("MATH-02",String(48/6+3*7-5)+".",String((84-14)/5+4*3)+".");
  check("MATH-03",frac(18,24)+" ; "+frac(18,24)+" > "+frac(5,8)+" ; "+frac(18*8+5*24,24*8)+".",
    [frac(12,18),frac(12*9+5*18,18*9),frac(12*9-5*18,18*9),frac(12*5,18*9),frac(12*9,18*5)].join(" ; ")+".");
  check("MATH-04",String(42/7*12)+" cahiers.",String(54/9*14)+" balles.");
  check("MATH-05",[3,2,1].map(n=>180/6*n).join(", ").replace(/, ([^,]+)$/," et $1")+" jetons.",[2,5].map(n=>84/7*n).join(" et ")+" pièces.");
 });
 it("recomputes lengths, angles, surface and volume",()=>{
  check("MATH-06","90° ; AB = "+Math.hypot(4,0)+" m ; AC = "+Math.hypot(0,3)+" m.","BC = "+Math.hypot(9-5,2-2)+" m ; BD = "+Math.hypot(5-5,7-2)+" m ; angle CBD = 90°.");
  check("MATH-07",2*3+" cm ; "+frac(90,360)+" du disque.",14/2+" cm ; "+frac(120,360)+" du disque ; une corde.");
  check("MATH-08",dec(2*(3.2+140/100))+" m.",dec(250/100+3+4)+" m.");
  check("MATH-09",8*6-2*3+" m².",6*5-3*2+" m².");
  const cyl=2**2*3,cone=4**2*6/3,sphere=4*3**3/3;
  check("MATH-10","Cylindre : "+cyl+"π cm³ ≈ "+dec(cyl*3.14,2)+" cm³ ; prisme : "+6*5+" cm³.","Cône : "+cone+"π cm³ ; sphère : "+sphere+"π cm³ ; carton : "+2*3*4+" L.");
 });
 it("recomputes time, units, average speed, density and weight",()=>{
  const duration=(h1:number,m1:number,h2:number,m2:number)=>(h2-h1)*60+m2-m1;const a=duration(9,48,11,17),b=duration(18,45,20,12);
  check("MATH-11",a+" min ; "+Math.floor(a/60)+" h "+a%60+".",b+" min ; "+space(b*60)+" s.");
  check("MATH-12",[space(2.4*100)+" cm",space(0.35*10000)+" cm²",space(0.008*1000)+" L"].join(" ; ")+".",[space(1.8*1000)+" m",space(2.25*10000)+" m²",space(0.065*1000)+" L"].join(" ; ")+".");
  const v=(18+12)/((45+30+15)/60);check("MATH-13",dec((12+9)/((30+30+15)/60))+" km/h.",v+" km/h ; "+dec(v/3.6,2)+" m/s.");
  const mass=0.85*3,density=2.4/0.003;
  check("MATH-14",dec(mass,2)+" kg ; "+dec(0.85/1)+" (sans unité) ; "+Math.round(mass*9.81)+" N.",density+" kg/m³ ; "+dec(density/1000)+" (sans unité) ; "+dec(2.4*9.81,2)+" N.");
 });
});
