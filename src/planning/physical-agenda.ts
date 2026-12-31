import {validPhysicalDate} from "./physical-practice";

export const PHYSICAL_AGENDA_CATEGORIES = {
  swim:"Natation",
  endurance:"Endurance / course",
  ppa:"Préparation générale PPA",
  technique:"Technique / mobilité",
  recovery:"Récupération"
} as const;
export type AgendaCategory=keyof typeof PHYSICAL_AGENDA_CATEGORIES;
export type AgendaStatus="planned"|"completed"|"cancelled";
export interface AgendaSlotInput {category:AgendaCategory;scheduledOn:string;durationMinutes:number}
export interface AgendaSlot extends AgendaSlotInput {slotId:string;version:number;status:AgendaStatus;recordedAt:string}
export const AGENDA_MAX_DAYS=180;
export const AGENDA_MAX_PENDING=60;
export const AGENDA_MIN_MINUTES=5;
export const AGENDA_MAX_MINUTES=180;
export function agendaMaximumDate(today:string):string{
  if(!validPhysicalDate(today))throw new Error("Date de référence invalide.");
  return new Date(Date.parse(today+"T00:00:00Z")+AGENDA_MAX_DAYS*86400000).toISOString().slice(0,10);
}
export function validateAgendaSlot(input:unknown):AgendaSlotInput {
  if(!input||typeof input!=="object"||Array.isArray(input))throw new Error("Créneau invalide.");
  const s=input as Record<string,unknown>;
  if(Object.keys(s).length!==3||typeof s.category!=="string"||!Object.hasOwn(PHYSICAL_AGENDA_CATEGORIES,s.category)||!validPhysicalDate(s.scheduledOn)||
    typeof s.durationMinutes!=="number"||!Number.isSafeInteger(s.durationMinutes)||s.durationMinutes<AGENDA_MIN_MINUTES||s.durationMinutes>AGENDA_MAX_MINUTES)
    throw new Error("Choisis une catégorie, une date valide et une durée entière de 5 à 180 minutes.");
  return {category:s.category as AgendaCategory,scheduledOn:s.scheduledOn,durationMinutes:s.durationMinutes};
}
export function validateAgendaDate(slot:AgendaSlotInput,today:string):void{
  if(slot.scheduledOn<today||slot.scheduledOn>agendaMaximumDate(today))throw new Error("Choisis une date entre aujourd’hui et les 180 prochains jours.");
}
