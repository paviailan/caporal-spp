import {getTrackPedagogicalCatalog} from "./catalog";
import {getOfficialMockExamPolicyRecord} from "./official-exam-policy";
import {fullMockQuestionPrefix,fullMockSpecialty,type FullMockPartId} from "./full-mock-format";
import {requiredMockReviews} from "./full-mock-review";
import {question,type FullMockDraft} from "./full-mock-subject";
import type {ExamTrack} from "./types";
export function syntheticDraft(track:ExamTrack="external-classic"):FullMockDraft {
 const c=getTrackPedagogicalCatalog(track);
 const parts=(["text-document-qcm",fullMockSpecialty(track)] as FullMockPartId[]).map((id,i)=>{
  const reading=i===0,chapters=c.domains.filter(d=>(d.id==="text-document")===reading).flatMap(d=>d.chapters);
  return {id,durationMinutes:60 as const,title:"Épreuve synthétique",instructions:"Test uniquement",documents:reading?[{id:"D1",title:"Texte synthétique",text:Array(650).fill("exemple").join(" ")}]:[],
   questions:Array.from({length:reading?25:track==="external-spv"?50:20},(_,j)=>question(fullMockQuestionPrefix(id)+String(j+1).padStart(2,"0"),chapters[j%chapters.length].id,[1],"Question synthétique "+id+" "+j,["Option A","Option B","Option C","Option D"],j===0?"AC":"B","Correction synthétique",reading?["D1"]:[]))};
 });
 return {id:track==="external-spv"?"test-original-spv":"test-original",version:1,track,status:"draft",title:"Brouillon synthétique",authoredAt:"2026-12-31",catalogueVersion:c.version,policyVersion:getOfficialMockExamPolicyRecord(track).version,sources:Array.from({length:4},(_,i)=>({title:"Référence synthétique "+i,url:"https://example.test/"+i,reference:"Fixt."})),scoring:{kind:"exact-match",pointsPerQuestion:1,incorrectPoints:0,blankPoints:0,note:"barème non officiel"},requiredReviews:requiredMockReviews(track),parts};
}
