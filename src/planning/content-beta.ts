import {isAuthenticatedUserId} from "./server-auth";
import type {ExamTrack} from "./types";
import type {LessonContent} from "./lessons";
import type {ContentSource} from "./content-source";
export const BETA_NOTICE="Contenu provisoire : pas de relecture humaine qualifiée enregistrée. Entraînement pédagogique uniquement, ni sujet officiel ni protocole d’intervention. Pour les gestes et pratiques réels, suis les référentiels en vigueur et les consignes des formateurs qualifiés.";
export const INITIAL_BANK_NOTICE="Le corpus initial de lecture et de mathématiques comprend des exercices originaux diffusés à titre pédagogique, sans relecture humaine documentée. Ce n’est ni une note officielle ni une preuve de qualification. Signale toute erreur.";
export type BetaKind="lesson"|"question";
export interface BetaKey{kind:BetaKind;id:string;version:number}
export interface BetaCard extends BetaKey{chapterId:string;title:string;domainId:string}
export interface BetaWorkspace{track:ExamTrack;lessons:BetaCard[];questions:BetaCard[];mockCount:number}
export interface BetaLesson extends BetaKey{kind:"lesson";chapterId:string;content:LessonContent}
export interface BetaQuestion extends BetaKey{kind:"question";chapterId:string;prompt:string;options:{id:string;text:string}[]}
export interface BetaAnswer{correct:boolean;correctOptionId:string;explanation:string;sources:ContentSource[]}
export class BetaError extends Error{constructor(public status:400|401|404|409,message:string){super(message)}}
const invalid=()=>new BetaError(400,"Contenu ou requête invalide.");
export function betaVersion(v:unknown):v is number{return typeof v==="number"&&Number.isInteger(v)&&v>0&&v<=2147483647;}
export function parseBetaKey(q:URLSearchParams):BetaKey|null{
 if([...q.keys()].length===0)return null;
 if([...q.keys()].length!==3||!q.has("kind")||!q.has("id")||!q.has("version")||new Set(q.keys()).size!==3)throw invalid();
 const kind=q.get("kind"),id=q.get("id"),raw=q.get("version");
 if((kind!=="lesson"&&kind!=="question")||!isAuthenticatedUserId(id)||!raw||!/^\d{1,10}$/.test(raw)||!betaVersion(Number(raw)))throw invalid();
 return {kind,id,version:Number(raw)};
}
export function parseBetaAnswer(raw:unknown):{id:string;version:number;selectedOptionId:string}{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw invalid();const b=raw as Record<string,unknown>;
 if(Object.keys(b).length!==3||!isAuthenticatedUserId(b.id)||!betaVersion(b.version)||!isAuthenticatedUserId(b.selectedOptionId))throw invalid();
 return {id:b.id,version:b.version,selectedOptionId:b.selectedOptionId};
}
