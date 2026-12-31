import type {ExamTrack} from "./types";
import {getOfficialMockExamPolicyRecord} from "./official-exam-policy";

export const ANNALE_CATALOGUE_VERSION="2026-12-31.1";
export const ANNALE_VERIFIED_AT="2026-12-31";
export const ANNALE_MINUTES=60;
export type AnnalePart="reading"|"maths"|"spv";
export type AnnaleCalculator="allowed"|"not-allowed"|"non-programmable"|"restricted-school-office"|"not-specified";
export const ANNALE_CALCULATOR_LABELS:Record<AnnaleCalculator,string>={allowed:"Calculatrice autorisée", "not-allowed":"Calculatrice interdite", "non-programmable":"Calculatrice non programmable autorisée", "restricted-school-office":"Calculatrice de collège/bureau non programmable, sans écran graphique ni mémoire alphanumérique", "not-specified":"Calculatrice : vérifier les consignes du sujet"};
export interface AnnaleResource {
  id:string;setId:string;organizer:string;year:number;part:AnnalePart;title:string;url:string;durationMinutes:60;verifiedAt:string;calculator:AnnaleCalculator;
}
export interface AnnaleSet {id:string;organizer:string;year:number;parts:AnnaleResource[]}
export interface AnnaleReference {id:string;title:string;url:string;kind:"guidance"|"jury-report";part?:AnnalePart;year?:number}
const aura="https://www.cdg-aura.fr/sites/default/files/";
const pdf="https://www.cdg-aura.fr/concours/caporal-sapeurs-pompiers";
const query="?height=900&iframe=true&width=1200";
const publisher="SDMIS / CDG 69 (zone Sud-Est)";
const titles:Record<AnnalePart,string>={reading:"Compréhension documentaire",maths:"Mathématiques",spv:"Activités et compétences de l'équipier SPV"};
const make=(setId:string,organizer:string,year:number,part:AnnalePart,url:string):AnnaleResource=>({
  id:setId+"-"+part,setId,organizer,year,part,title:titles[part],url,durationMinutes:60,verifiedAt:ANNALE_VERIFIED_AT,
  calculator:part==="maths"?(year===2025?"non-programmable":year===2023?"restricted-school-office":"allowed"):part==="reading"&&year===2021?"not-specified":"not-allowed"
});
// Actual public publisher links only. No subject, answer key or scoring rules
// are reproduced; the header and publication index were checked on 31/12/2026.
const auraSets:[number,string,string,string][]=[
  [2025,"2025-capospp-qcm-edt.pdf","2025-capospp-qcm-math.pdf","2025-capospp-qcm-spv.pdf"],
  [2023,"2023-concours_caporal_spp_-_sujet_qcm_texte.pdf","2023-concours_caporal_spp_-_sujet_qcm_maths.pdf","2023-concours_caporal_spp_-_sujet_qcm_spv.pdf"],
  [2021,"cdg69-capospp-2021-ext-qcm_etude_de_texte.pdf","cdg69-capospp-2021-ext-qcm_math.pdf","cdg69-capospp-2021-ext-qcm_equipier_spv.pdf"]
];
const resources:AnnaleResource[]=auraSets.flatMap(([year,reading,maths,spv])=>
  ([["reading",reading],["maths",maths],["spv",spv]] as const).map(([part,file])=>make("aura-"+year,publisher,year,part,aura+"Annales/"+file+query)));
const references:AnnaleReference[]=[
  {id:"cadrage-reading",title:"Note de cadrage — lecture documentaire",kind:"guidance",part:"reading",url:aura+"Notes%20de%20cadrage/capospp-ext-cadrage_qcm_etude_textes.pdf"+query},
  {id:"cadrage-maths",title:"Note de cadrage — mathématiques",kind:"guidance",part:"maths",url:aura+"Notes%20de%20cadrage/capospp-ext-cadrage_qcm_math_0.pdf"+query},
  {id:"cadrage-spv",title:"Note de cadrage — équipier SPV",kind:"guidance",part:"spv",url:aura+"Notes%20de%20cadrage/capospp-ext-cadrage_qcm_equipier_spv_0.pdf"+query},
  {id:"jury-2025",title:"Rapport du jury — session 2025 (SDMIS / CDG 69)",kind:"jury-report",year:2025,url:aura+"Rapport%20de%20jurys/rapport_president_jury_concours_caporal_2025_sdmis_cdg69.pdf"+query},
  {id:"jury-2021",title:"Rapport du jury — session 2021 (SDMIS / CDG 69)",kind:"jury-report",year:2021,url:aura+"Rapport%20de%20jurys/2021_concours_caporal_rapport_presidente_jury.pdf"+query}
];
export function annalePartAllowed(track:ExamTrack,part:unknown):part is AnnalePart{
  return (track==="external-classic"&&(part==="reading"||part==="maths"))||(track==="external-spv"&&(part==="reading"||part==="spv"));
}
export function getOfficialAnnaleCatalogue(track:ExamTrack){
  const policy=getOfficialMockExamPolicyRecord(track);
  if(policy.parts.length!==2||policy.parts.some(p=>p.durationMinutes!==ANNALE_MINUTES))throw new Error("Annale policy requires review");
  const sets=new Map<string,AnnaleSet>();
  for(const resource of resources){
    if(!annalePartAllowed(track,resource.part))continue;
    const set=sets.get(resource.setId)??{id:resource.setId,organizer:resource.organizer,year:resource.year,parts:[]};
    set.parts.push({...resource});sets.set(set.id,set);
  }
  return {version:ANNALE_CATALOGUE_VERSION,verifiedAt:ANNALE_VERIFIED_AT,track,sets:[...sets.values()].sort((a,b)=>b.year-a.year||a.id.localeCompare(b.id)),
    references:references.filter(r=>!r.part||annalePartAllowed(track,r.part)).map(r=>({...r})),publisherIndex:pdf};
}
export function findOfficialAnnale(track:ExamTrack,id:string):AnnaleResource|undefined{
  const match=resources.find(r=>r.id===id&&annalePartAllowed(track,r.part));
  return match?{...match}:undefined;
}
export type AnnalePracticeStatus="in-progress"|"submitted"|"expired";
export interface AnnalePracticeSession {id:string;resource:AnnaleResource;catalogueVersion:string;startedAt:string;finishedAt:string|null;status:AnnalePracticeStatus}
export interface AnnalePracticeView {session:AnnalePracticeSession;serverTime:string;remainingSeconds:number;elapsedSeconds:number}
export interface AnnaleWorkspace {preparationId:string;catalogue:ReturnType<typeof getOfficialAnnaleCatalogue>;current:AnnalePracticeView|null;recent:AnnalePracticeSession[]}
export function annaleDeadline(session:AnnalePracticeSession):string{
  return new Date(Date.parse(session.startedAt)+ANNALE_MINUTES*60000).toISOString();
}
export function closeAnnalePractice(s:AnnalePracticeSession,now:string,submit=false):AnnalePracticeSession{
  if(s.status!=="in-progress")return s;
  if(Date.parse(now)<Date.parse(s.startedAt))throw new Error("Clock precedes start");
  const end=annaleDeadline(s);
  if(Date.parse(now)>=Date.parse(end))return {...s,status:"expired",finishedAt:end};
  return submit?{...s,status:"submitted",finishedAt:now}:s;
}
export function annalePracticeView(s:AnnalePracticeSession,now:string):AnnalePracticeView{
  const time=Date.parse(s.finishedAt??now),start=Date.parse(s.startedAt);
  if(!Number.isFinite(time)||!Number.isFinite(start)||time<start)throw new Error("Invalid annale practice time");
  const elapsedSeconds=Math.min(ANNALE_MINUTES*60,Math.floor((time-start)/1000));
  return {session:s,serverTime:now,elapsedSeconds,remainingSeconds:s.status==="in-progress"?Math.max(0,ANNALE_MINUTES*60-elapsedSeconds):0};
}
