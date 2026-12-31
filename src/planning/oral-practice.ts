import { getOfficialOralExamFormat } from "./official-exam-policy";
import type { ExamTrack } from "./types";
import type { OralPreparationPolicy } from "./program";

export const ORAL_GUIDE_VERSION = "2026-12-31.1";
export const ORAL_CRITERIA = [
  {id:"presentation",title:"Présentation",question:"Ai-je présenté mon parcours de façon structurée, claire et dans le temps imparti ?",tip:"Prépare une introduction, deux ou trois exemples concrets et une conclusion courte."},
  {id:"motivation",title:"Motivation",question:"Ai-je expliqué une motivation personnelle et réaliste pour le métier ?",tip:"Relie tes motivations aux exigences du service, avec un exemple concret plutôt qu'une formule générale."},
  {id:"aptitude",title:"Aptitudes professionnelles",question:"Ai-je illustré le travail en équipe, la responsabilité et le respect du cadre ?",tip:"Décris une situation, ton rôle, ton action et le retour que tu en as tiré. N'invente pas d'expérience."},
  {id:"environment",title:"Environnement professionnel",question:"Ai-je expliqué avec précision ce que je connais de l'organisation et des missions ?",tip:"Revois les notions institutionnelles dans les supports validés et distingue les faits des suppositions."}
] as const;
export type OralCriterion = typeof ORAL_CRITERIA[number]["id"];
export type OralLevel = "work-on" | "developing" | "comfortable";
export type OralAssessment = Record<OralCriterion, OralLevel>;
export type OralTopicId = "motivation" | "teamwork" | "environment";
export interface OralTopic {id:OralTopicId;title:string;prompts:string[]}
export function oralTopics(track:ExamTrack):OralTopic[] {
  return [
    {id:"motivation",title:"Parcours et motivation",prompts:[
      "Qu’est-ce qui t’amène à choisir le métier de sapeur-pompier professionnel aujourd’hui ?",
      track==="external-spv"?"Quel apprentissage tiré de ton engagement SPV souhaites-tu transposer au métier professionnel ?":"Quel apprentissage tiré de ton parcours personnel ou professionnel souhaites-tu transposer au métier ?",
      "Quelles contraintes du métier as-tu identifiées et comment te prépares-tu à les assumer ?",
      "Comment expliquerais-tu la place du service public dans ta motivation ?"]},
    {id:"teamwork",title:"Équipe et responsabilités",prompts:[
      "Décris une expérience de travail en équipe et ce que tu as appris de ton rôle.",
      "Comment réagis-tu lorsqu’un collègue et toi êtes en désaccord sur la manière de travailler ?",
      "Comment accueilles-tu un retour critique sur ton travail ? Donne un exemple.",
      "Que signifie pour toi exercer des responsabilités en respectant le cadre hiérarchique ?"]},
    {id:"environment",title:"Culture professionnelle",prompts:[
      "Explique avec tes mots les grandes missions d’un service d’incendie et de secours.",
      "Comment distinguerais-tu les rôles d’un sapeur-pompier volontaire et d’un professionnel, sans opposer les deux engagements ?",
      "Pourquoi la formation continue et le retour d’expérience comptent-ils dans le métier ?",
      "Comment présente-t-on selon toi les valeurs du service public à une personne qui ne connaît pas les sapeurs-pompiers ?"]}
  ];
}
/** A URL may suggest a theme, but never start or replace a simulation. */
export function isOralTopicId(value:unknown):value is OralTopicId {
  return value==="motivation"||value==="teamwork"||value==="environment";
}
export function oralPracticeHref(topicId:unknown):string {
  return isOralTopicId(topicId)?"/candidat/oral?theme="+encodeURIComponent(topicId):"/candidat/oral";
}
/** Up to three sessions, every two calendar weeks ending with the last study
 * week. A target exam date is only an anchor, not an actual admission date.
 * The engine places these sessions solely in residual capacity. */
export function createCandidateOralPreparationPolicy(track:ExamTrack,startDate:string,examDate:string):OralPreparationPolicy {
  const day=86_400_000;
  const parse=(value:string)=>{
    const t=Date.parse(value+"T00:00:00.000Z");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==value)throw new Error("Invalid oral planning date");
    return t;
  };
  const start=parse(startDate),exam=parse(examDate);
  if(exam<=start)throw new Error("Invalid oral planning horizon");
  const firstMonday=start-((new Date(start).getUTCDay()+6)%7)*day;
  const lastStudyWeek=Math.floor((exam-day-firstMonday)/(7*day))+1;
  const firstWeekNumber=lastStudyWeek-2*Math.min(2,Math.floor((lastStudyWeek-1)/2));
  return {track,firstWeekNumber,cadenceWeeks:2,durationMinutes:getOfficialOralExamFormat(track).durationMinutes+5,
    topics:oralTopics(track).map(({id,title})=>({id,title}))};
}
export interface OralSession {
  id:string;track:ExamTrack;topic:OralTopic;guideVersion:string;
  startedAt:string;presentationFinishedAt:string|null;finishedAt:string|null;
  status:"in-progress"|"submitted"|"expired";
  assessment:OralAssessment|null;assessedAt:string|null;
}
export interface OralView {
  session:OralSession;
  phase:"presentation"|"interview"|"closed";
  serverTime:string;remainingSeconds:number;phaseRemainingSeconds:number;
}
export interface OralWorkspace {
  track:ExamTrack; format:ReturnType<typeof getOfficialOralExamFormat>;
  topics:OralTopic[];current:OralView|null;
  recent:(Pick<OralSession,"id"|"startedAt"|"finishedAt"|"status"|"assessment"> & {topicTitle:string})[];
}
export function validateOralAssessment(value:unknown):OralAssessment {
  if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("Grille invalide.");
  const r=value as Record<string,unknown>;
  if(Object.keys(r).length!==ORAL_CRITERIA.length||ORAL_CRITERIA.some(c=>typeof r[c.id]!=="string"||!["work-on","developing","comfortable"].includes(r[c.id] as string)))
    throw new Error("Renseigne chaque critère avec un niveau proposé.");
  return Object.fromEntries(ORAL_CRITERIA.map(c=>[c.id,r[c.id]])) as OralAssessment;
}
function instant(value:string):number {const n=Date.parse(value);if(!Number.isFinite(n))throw new Error("Invalid oral time");return n}
export function oralDeadline(s:OralSession):string {
  return new Date(instant(s.startedAt)+getOfficialOralExamFormat(s.track).durationMinutes*60_000).toISOString();
}
export function oralView(s:OralSession,now:string):OralView {
  const format=getOfficialOralExamFormat(s.track), start=instant(s.startedAt), current=instant(now);
  if(current<start)throw new Error("Clock precedes start");
  const deadline=instant(oralDeadline(s));
  if(s.status!=="in-progress"||current>=deadline)return {session:s,phase:"closed",serverTime:now,remainingSeconds:0,phaseRemainingSeconds:0};
  const presentUntil=Math.min(start+format.presentationMaxMinutes*60_000,s.presentationFinishedAt?instant(s.presentationFinishedAt):Infinity);
  const phase=current<presentUntil?"presentation":"interview";
  return {session:s,phase,serverTime:now,remainingSeconds:Math.ceil((deadline-current)/1000),phaseRemainingSeconds:Math.ceil(((phase==="presentation"?presentUntil:deadline)-current)/1000)};
}
export function createOralSession(id:string,track:ExamTrack,topicId:OralTopicId,now:string):OralSession {
  instant(now);const topic=oralTopics(track).find(t=>t.id===topicId);
  if(!topic)throw new Error("Thème inconnu.");
  return {id,track,topic,guideVersion:ORAL_GUIDE_VERSION,startedAt:now,presentationFinishedAt:null,finishedAt:null,status:"in-progress",assessment:null,assessedAt:null};
}
export function expireOralSession(s:OralSession,now:string):OralSession {
  return s.status==="in-progress"&&instant(now)>=instant(oralDeadline(s))?{...s,status:"expired",finishedAt:oralDeadline(s)}:s;
}
export function endOralPresentation(s:OralSession,now:string):OralSession {
  if(oralView(s,now).phase!=="presentation")return s;
  return {...s,presentationFinishedAt:now};
}
export function submitOralSession(s:OralSession,now:string):OralSession {
  const effective=expireOralSession(s,now);
  return effective.status==="in-progress"?{...effective,status:"submitted",finishedAt:now}:effective;
}
