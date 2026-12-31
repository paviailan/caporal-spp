import {getTrackPedagogicalCatalog} from "./catalog";
import {question,type FullMockDraft} from "./full-mock-subject";
export function syntheticDraft():FullMockDraft {
 const c=getTrackPedagogicalCatalog("external-classic");
 const parts=(["text-document-qcm","maths-qcm"] as const).map((id,i)=>{
  const reading=i===0,chapters=c.domains.filter(d=>(d.id==="text-document")===reading).flatMap(d=>d.chapters);
  return {id,durationMinutes:60 as const,title:"Épreuve synthétique",instructions:"Test uniquement",documents:reading?[{id:"D1",title:"Texte synthétique",text:Array(650).fill("exemple").join(" ")}]:[],
   questions:Array.from({length:reading?25:20},(_,j)=>question((reading?"R":"M")+String(j+1).padStart(2,"0"),chapters[j%chapters.length].id,[1],"Question synthétique "+id+" "+j,["Option A","Option B","Option C","Option D"],j===0?"AC":"B","Correction synthétique",reading?["D1"]:[]))};
 });
 return {id:"test-original",version:1,track:"external-classic",status:"draft",title:"Brouillon synthétique",authoredAt:"2026-12-31",catalogueVersion:c.version,policyVersion:"2026-12-04.1",sources:Array.from({length:4},(_,i)=>({title:"Référence synthétique "+i,url:"https://example.test/"+i,reference:"Fixt."})),scoring:{kind:"exact-match",pointsPerQuestion:1,incorrectPoints:0,blankPoints:0,note:"barème non officiel"},requiredReviews:["source","pedagogical"],parts};
}
