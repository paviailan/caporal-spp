import type { ExamTrack } from "./types";
import type {AgendaSlot} from "./physical-agenda";

/** National requirements only; no calculation of an official mark from training data. */
export const PHYSICAL_FORMAT = {
  verifiedAt:"2026-12-31",
  coefficient:4,
  events:[
    {kind:"swim",title:"Natation · 50 m nage libre",description:"Épreuve éliminatoire, non notée. Temps réglementaires maximaux : hommes 50 s, femmes 60 s."},
    {kind:"ppa",title:"Parcours professionnel adapté (PPA)",description:"Six étapes, avec comptage des cinq premières étapes et des distances validées lors de la dernière. Temps réglementaire : hommes 4 min, femmes 5 min 30."},
    {kind:"luc-leger",title:"Endurance cardio-respiratoire (Luc Léger)",description:"Course en navettes de 20 m, avec paliers d'une minute. Barème national distinct selon le sexe ; voir l'annexe officielle."}
  ],
  sources:[
    {title:"Décret 2020-1474, art. 3 — coefficient",url:"https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000042587420"},
    {title:"Décret 2020-1474, art. 54 — élimination",url:"https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000042587312"},
    {title:"Arrêté du 30 novembre 2020, art. 2–3 et annexe — modalités et barèmes",url:"https://www.legifrance.gouv.fr/loda/id/JORFTEXT000042580385"}
  ],
  notice:"Dans le concours, les épreuves sont réalisées dans cet ordre, avec au moins une heure entre elles et un seul essai par épreuve. Les deux notes PPA et Luc Léger sont moyennées (coefficient 4) ; une moyenne inférieure à 8/20 ou un échec en natation entraîne l'élimination. Consulte les éventuelles dispositions particulières et consignes de ton organisateur."
} as const;
export type PhysicalKind=typeof PHYSICAL_FORMAT.events[number]["kind"];
export interface PhysicalMeasureInput {kind:PhysicalKind;performedOn:string;valueA:number;valueB:number}
export interface PhysicalMeasure extends PhysicalMeasureInput {id:string;recordedAt:string}
export interface PhysicalWorkspace {
  preparationId:string;track:ExamTrack;enabled:boolean;version:number;today:string;
  format:typeof PHYSICAL_FORMAT;latest:PhysicalMeasure[];recent:PhysicalMeasure[];
  agenda:AgendaSlot[];agendaHistory:AgendaSlot[];
}
export function validPhysicalDate(value:unknown):value is string {
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const n=Date.parse(value+"T00:00:00Z");
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===value&&value>="1900-01-01";
}
export function validatePhysicalMeasure(input:unknown):PhysicalMeasureInput{
  if(!input||typeof input!=="object"||Array.isArray(input))throw new Error("Mesure invalide.");
  const m=input as Record<string,unknown>,a=m.valueA,b=m.valueB;
  if(Object.keys(m).length!==4||!validPhysicalDate(m.performedOn)||typeof a!=="number"||typeof b!=="number"||!Number.isSafeInteger(a)||!Number.isSafeInteger(b))
    throw new Error("Date et valeurs entières requises.");
  if(m.kind==="swim"&&a>=10&&a<=600&&b===0)return {kind:m.kind,performedOn:m.performedOn,valueA:a,valueB:b};
  if(m.kind==="ppa"&&a>=0&&a<=5&&b>=0&&b<=15&&(a===5||b===0))return {kind:m.kind,performedOn:m.performedOn,valueA:a,valueB:b};
  if(m.kind==="luc-leger"&&a>=0&&a<=25&&b>=0&&b<=59)return {kind:m.kind,performedOn:m.performedOn,valueA:a,valueB:b};
  throw new Error("Vérifie les unités et les limites de saisie de cette épreuve.");
}
export function physicalMeasureLabel(m:PhysicalMeasureInput):string{
  switch(m.kind){
    case "swim":return m.valueA<60?`${m.valueA} s`:`${Math.floor(m.valueA/60)} min ${String(m.valueA%60).padStart(2,"0")} s`;
    case "ppa":return `${m.valueA}/5 étapes initiales · ${m.valueB}/15 longueurs finales`;
    case "luc-leger":return `Palier ${m.valueA} + ${m.valueB} s`;
  }
}
