"use client";
import {useId,useState} from "react";
import {CONTENT_REPORT_CATEGORIES,type ContentReportTarget,type ContentReportCategory} from "@/planning/content-report";
const labels:Record<ContentReportCategory,string>={incorrect:"Erreur de contenu ou de correction",ambiguous:"Formulation ambiguë",outdated:"Information obsolète",source:"Source manquante ou erronée",technical:"Problème d’affichage ou de lien",other:"Autre"};
export function ContentReportButton({target,label="Signaler une erreur"}:{target:ContentReportTarget;label?:string}){
 const id=useId(),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[category,setCategory]=useState<ContentReportCategory>("incorrect"),[description,setDescription]=useState(""),[error,setError]=useState(""),[sent,setSent]=useState("");
 async function submit(event:React.FormEvent){event.preventDefault();if(busy||!description.trim()||sent)return;setBusy(true);setError("");try{const r=await fetch("/api/candidate/content-reports",{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({...target,category,description})});const p=await r.json();if(!r.ok)throw Error(p.error?.message??"Signalement non envoyé.");setSent(p.data.duplicate?"Tu as déjà signalé cette version. Ton retour est enregistré.":"Signalement enregistré. Merci pour ton retour.");setOpen(false)}catch(e){setError(e instanceof Error?e.message:"Envoi interrompu. Réessaie.")}finally{setBusy(false)}}
 return <div className="contentReport" style={{marginBlock:12}}>{sent?<p className="reportSuccess" role="status">{sent}</p>:<>
  <button type="button" className="reportOpenButton" aria-expanded={open} onClick={()=>setOpen(!open)} disabled={busy}>⚑ {label}</button>
  {open&&<form className="reportForm" onSubmit={submit}>
   <label htmlFor={id+"-category"}>Nature du problème</label><select id={id+"-category"} value={category} onChange={e=>setCategory(e.target.value as ContentReportCategory)} disabled={busy}>{CONTENT_REPORT_CATEGORIES.map(c=><option key={c} value={c}>{labels[c]}</option>)}</select>
   <label htmlFor={id+"-description"}>Décris le problème (obligatoire)</label><textarea id={id+"-description"} value={description} onChange={e=>setDescription(e.target.value)} required rows={3} maxLength={2000} disabled={busy}/>
   <p className="reportPrivacy">Le signalement concerne cette version exacte. Ne saisis pas d’information personnelle ou de donnée de santé. Le contenu ne change pas automatiquement.</p>
   {error&&<p role="alert" className="authError">{error}</p>}
   <div className="reportActions"><button type="button" className="reportCancel" onClick={()=>{setOpen(false);setError("")}} disabled={busy}>Annuler</button><button type="submit" className="reportSubmit" disabled={busy||!description.trim()}>{busy?"Envoi…":"Envoyer"}</button></div>
  </form>}
 </>}</div>;
}
