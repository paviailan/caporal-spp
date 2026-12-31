"use client";
import {useState} from "react";
import {AGENDA_MAX_MINUTES,AGENDA_MIN_MINUTES,agendaMaximumDate,PHYSICAL_AGENDA_CATEGORIES,validateAgendaSlot,validateAgendaDate,type AgendaCategory,type AgendaSlot} from "@/planning/physical-agenda";
import type {PhysicalWorkspace} from "@/planning/physical-practice";
import type {PhysicalAction} from "@/auth/neon-candidate-physical-practice-repository";

type AgendaAction=Extract<PhysicalAction,{action:"agenda-create"|"agenda-edit"|"agenda-status"}>;
const labels={planned:"À faire",completed:"Réalisée (déclarée)",cancelled:"Annulée"} as const;
function formatDate(s:string){return new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium"}).format(new Date(s+"T12:00:00"))}

export function PhysicalAgenda({workspace,busy,onAction}:{workspace:PhysicalWorkspace;busy:boolean;onAction:(action:AgendaAction)=>Promise<boolean>}){
  const [category,setCategory]=useState<AgendaCategory>("swim"),[date,setDate]=useState(workspace.today),[minutes,setMinutes]=useState("");
  const [editing,setEditing]=useState<AgendaSlot|null>(null),[preview,setPreview]=useState<AgendaAction|null>(null);
  const scope={preparationId:workspace.preparationId,expectedVersion:workspace.version};
  const pending=(workspace.agenda??[]).filter(s=>s.status==="planned"),closed=(workspace.agenda??[]).filter(s=>s.status!=="planned");
  const maxDate=agendaMaximumDate(workspace.today),plannedMinutes=pending.filter(s=>s.scheduledOn===date&&s.slotId!==editing?.slotId).reduce((sum,s)=>sum+s.durationMinutes,0);
  let valid=false;
  try{
    if(minutes!==""){const candidate=validateAgendaSlot({category,scheduledOn:date,durationMinutes:Number(minutes)});validateAgendaDate(candidate,workspace.today);valid=!pending.some(s=>s.slotId!==editing?.slotId&&s.category===candidate.category&&s.scheduledOn===candidate.scheduledOn)&&(!editing||editing.category!==category||editing.scheduledOn!==date||editing.durationMinutes!==Number(minutes));}
  }catch{/* displayed input constraints; server validates again */}
  function reset(){setEditing(null);setPreview(null);setCategory("swim");setDate(workspace.today);setMinutes("")}
  function edit(s:AgendaSlot){setEditing(s);setCategory(s.category);setDate(s.scheduledOn);setMinutes(String(s.durationMinutes));setPreview(null)}
  function previewForm(){
    if(!valid||busy||preview)return;
    const slot=validateAgendaSlot({category,scheduledOn:date,durationMinutes:Number(minutes)});
    setPreview(editing?{action:"agenda-edit",...scope,slotId:editing.slotId,expectedSlotVersion:editing.version,slot}:{action:"agenda-create",...scope,slot});
  }
  function previewStatus(s:AgendaSlot,status:"completed"|"cancelled"){
    setPreview({action:"agenda-status",...scope,slotId:s.slotId,expectedSlotVersion:s.version,status});
  }
  const confirmingSlot=preview?.action==="agenda-status"?pending.find(s=>s.slotId===preview.slotId):preview?.slot;
  const stale=!!preview&&(preview.expectedVersion!==workspace.version||("slotId" in preview&&pending.find(s=>s.slotId===preview.slotId)?.version!==preview.expectedSlotVersion));
  return <section className="qcmCard objectiveDiagnostic" id="agenda-physique">
    <h2>Mon agenda physique</h2>
    <p>Choisis toi-même les jours, les activités et le temps que tu souhaites réserver. Ce n'est pas une prescription d'entraînement : aucune intensité ni test maximal n'est imposé. Les créneaux sont indépendants du programme écrit ; vérifie tes disponibilités cumulées et prévois de la récupération.</p>
    <form className="authForm" onSubmit={event=>{event.preventDefault();previewForm()}}>
      <h3>{editing?"Modifier un créneau":"Prévoir un créneau"}</h3>
      <label>Activité physique<select aria-label="Activité physique" value={category} disabled={busy||!!preview} onChange={event=>setCategory(event.target.value as AgendaCategory)}>{Object.entries(PHYSICAL_AGENDA_CATEGORIES).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
      <label>Date du créneau<input type="date" required min={workspace.today} max={maxDate} value={date} disabled={busy||!!preview} onChange={event=>setDate(event.target.value)}/></label>
      <label>Temps réservé (min)<input type="number" required min={AGENDA_MIN_MINUTES} max={AGENDA_MAX_MINUTES} step={1} value={minutes} disabled={busy||!!preview} onChange={event=>setMinutes(event.target.value)}/></label>
      <small>5 à 180 minutes, jusqu'à 180 jours à l'avance : limites de saisie, pas objectifs sportifs. Un créneau par activité et par date.</small>
      {plannedMinutes>0&&<p>Autres créneaux physiques prévus ce jour : {plannedMinutes} min.</p>}
      {pending.some(s=>s.slotId!==editing?.slotId&&s.category===category&&s.scheduledOn===date)&&<p>Un créneau de cette activité existe déjà à cette date.</p>}
      {pending.length>=60&&!editing&&<p>Limite de 60 créneaux à renseigner : clôture d’abord les anciens.</p>}
      <button type="submit" className="primaryLink" disabled={busy||!!preview||!valid||(!editing&&pending.length>=60)}>Voir le récapitulatif</button>
      {editing&&!preview&&<button type="button" className="secondaryLink" disabled={busy} onClick={reset}>Annuler la modification</button>}
    </form>
    {preview&&<div className="candidateProgramWarnings" role="group" aria-label="Confirmer le créneau physique">
      <h3>{preview.action==="agenda-create"?"Confirmer le nouveau créneau":preview.action==="agenda-edit"?"Confirmer la modification":preview.status==="completed"?"Confirmer la réalisation déclarée":"Confirmer l'annulation"}</h3>
      {confirmingSlot&&<p><strong>{PHYSICAL_AGENDA_CATEGORIES[confirmingSlot.category]}</strong> · {formatDate(confirmingSlot.scheduledOn)} · {confirmingSlot.durationMinutes} min réservées.</p>}
      {preview.action==="agenda-edit"&&editing&&<p>Avant : {PHYSICAL_AGENDA_CATEGORIES[editing.category]} · {formatDate(editing.scheduledOn)} · {editing.durationMinutes} min.</p>}
      <p>{preview.action==="agenda-status"?"Cette décision est conservée dans l'historique et ne modifie aucun résultat.":"La séance n'est enregistrée qu'après ta confirmation."}</p>
      {stale&&<p role="alert">Ce créneau ou tes réglages ont changé. Annule et vérifie les valeurs actualisées.</p>}
      <div className="assessmentActions"><button type="button" className="primaryLink" disabled={busy||stale} onClick={async()=>{if(await onAction(preview))reset()}}>Confirmer le créneau</button><button type="button" className="secondaryLink" disabled={busy} onClick={()=>setPreview(null)}>Annuler</button></div>
    </div>}
    <h3>Créneaux à renseigner ({pending.length})</h3>
    {pending.length===0?<p>Aucun créneau prévu.</p>:<ul className="weeklySuggestions">{pending.map(s=><li key={s.slotId}>
      <strong>{PHYSICAL_AGENDA_CATEGORIES[s.category]} · {formatDate(s.scheduledOn)}</strong><p>{s.durationMinutes} min réservées · {s.scheduledOn<workspace.today?"Date passée, à renseigner":labels.planned}</p>
      <div className="assessmentActions">
        <button type="button" className="secondaryLink" disabled={busy||!!preview} onClick={()=>edit(s)}>Modifier</button>
        <button type="button" className="secondaryLink" disabled={busy||!!preview||s.scheduledOn>workspace.today} onClick={()=>previewStatus(s,"completed")}>Marquer réalisée</button>
        <button type="button" className="secondaryLink" disabled={busy||!!preview} onClick={()=>previewStatus(s,"cancelled")}>Annuler le créneau</button>
      </div>
    </li>)}</ul>}
    <h3>Derniers créneaux clôturés</h3>
    {closed.length===0?<p>Aucun créneau clôturé.</p>:<ul className="weeklySuggestions">{closed.map(s=><li key={s.slotId}><strong>{PHYSICAL_AGENDA_CATEGORIES[s.category]} · {formatDate(s.scheduledOn)}</strong><p>{s.durationMinutes} min réservées · {labels[s.status]}</p></li>)}</ul>}
    <details><summary>Historique des 60 dernières versions</summary>
      {(workspace.agendaHistory??[]).length===0?<p>Aucun historique.</p>:<ul className="weeklySuggestions">{workspace.agendaHistory.map(s=><li key={s.slotId+":"+s.version}><strong>{PHYSICAL_AGENDA_CATEGORIES[s.category]} · version {s.version}</strong><p>{formatDate(s.scheduledOn)} · {s.durationMinutes} min réservées · {labels[s.status]}</p></li>)}</ul>}
    </details>
  </section>;
}
