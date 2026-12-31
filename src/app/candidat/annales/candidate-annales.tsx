"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ContentReportButton} from "../components/content-report-button";
import {useRouter} from "next/navigation";
import {annalePartAllowed,ANNALE_MINUTES,ANNALE_CALCULATOR_LABELS,type AnnaleResource,type AnnaleWorkspace} from "@/planning/official-annales";
import type {AnnaleAction} from "@/auth/neon-candidate-annale-repository";
const endpoint="/api/candidate/annales";
const time=(n:number)=>Math.floor(n/60)+":"+String(n%60).padStart(2,"0");
const date=(value:string)=>new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium",timeStyle:"short"}).format(new Date(value));

export function CandidateAnnales({preferredPart}:{preferredPart?:string}){
 const router=useRouter();
 const [workspace,setWorkspace]=useState<AnnaleWorkspace|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const [remaining,setRemaining]=useState(0),[filter,setFilter]=useState<string>(preferredPart??"all");
 const [confirm,setConfirm]=useState<AnnaleResource|null>(null),[confirmEnd,setConfirmEnd]=useState(false);
 const inFlight=useRef(false),asOf=useRef({received:0,seconds:0});
 const current=workspace?.current,active=!!current;
 const refresh=useCallback(async(action?:AnnaleAction)=>{
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);setError("");
  try{
   const response=await fetch(endpoint,{cache:"no-store",credentials:"same-origin",...(action?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(action)}:{})});
   if(response.status===401){router.replace("/connexion");return}
   const payload=await response.json();if(!response.ok)throw new Error(payload.error?.message??"Réessaie.");
   const next=payload.data as AnnaleWorkspace;setWorkspace(next);
   asOf.current={received:performance.now(),seconds:next.current?.remainingSeconds??0};setRemaining(asOf.current.seconds);
   if(action){setConfirm(null);setConfirmEnd(false);}
  }catch(e){setError(e instanceof Error?e.message:"Connexion interrompue. Actualise.")}
  finally{inFlight.current=false;setBusy(false)}
 },[router]);
 useEffect(()=>{void refresh()},[refresh]);
 useEffect(()=>{
  if(!active)return;
  const timer=window.setInterval(()=>{
   const seconds=Math.max(0,asOf.current.seconds-Math.floor((performance.now()-asOf.current.received)/1000));
   setRemaining(seconds);if(seconds===0&&!inFlight.current&&!error)void refresh();
  },500);
  const visible=()=>{if(!document.hidden)void refresh()};
  document.addEventListener("visibilitychange",visible);
  return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",visible)};
 },[active,error,refresh]);
 const catalogue=workspace?.catalogue;
 const selected=filter==="all"||!catalogue||annalePartAllowed(catalogue.track,filter)?filter:"all";
 const finishedIds=new Set(workspace?.recent.map(s=>s.resource.id)??[]);
 return <main className="qcmShell">
  <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><Link href="/candidat/examens" className="backLink">Retour aux examens</Link></header>
  <section className="qcmCard objectiveDiagnostic">
   <p className="eyebrow">ADMISSIBILITÉ · SUJETS AUTHENTIQUES</p><h1>Annales officielles</h1>
   <p>Entraîne-toi sur les sujets publiés par les organisateurs. Ouvre le PDF officiel, réponds sur ton propre support puis lance le chronomètre de 60 minutes lorsque tu es prêt. Les deux parties d'une session peuvent être réalisées séparément.</p>
   <p><strong>Pas de correction automatique ni de note de jury.</strong> Le barème, le nombre de bonnes réponses possibles, les pénalités et le matériel autorisé varient : lis les consignes sur chaque PDF. Les sujets SPV anciens peuvent utiliser des référentiels aujourd'hui actualisés ; vérifie les sources en vigueur.</p>
   <p>Ce module ne stocke ni les documents, ni tes réponses, ni une note. Il ne valide pas automatiquement les séances du planning, et ne remplace pas les consignes du concours.</p>
   {error&&<div role="alert" className="authError">{error} <button type="button" className="secondaryLink" disabled={busy} onClick={()=>void refresh()}>Actualiser</button></div>}
   {!workspace&&!error&&<p role="status">Chargement…</p>}
  </section>
  {current&&workspace&&<section className="qcmCard objectiveDiagnostic" id="chronometre">
   <p className="eyebrow">CHRONOMÈTRE PERSONNEL</p><h2>{current.session.resource.year} · {current.session.resource.title}</h2><p>{current.session.resource.organizer} · {ANNALE_CALCULATOR_LABELS[current.session.resource.calculator]}</p>
   <a className="secondaryLink" href={current.session.resource.url} target="_blank" rel="noreferrer">Ouvrir le sujet officiel (PDF)</a>
   <div className="assessmentProgress"><strong role="timer" aria-label="Temps restant de l'annale">{time(remaining)}</strong><small>Temps restant · le chrono continue si tu quittes la page.</small><progress aria-label="Temps écoulé" value={ANNALE_MINUTES*60-remaining} max={ANNALE_MINUTES*60}/></div>
   {remaining===0?<p role="status">Temps écoulé. Récupération du bilan de temps…</p>:confirmEnd?
    <div className="assessmentActions"><p>Clôturer définitivement ce chronomètre ? Les réponses restent sur ton support personnel.</p><button className="primaryLink" disabled={busy} onClick={()=>void refresh({action:"submit",preparationId:workspace.preparationId,sessionId:current.session.id})}>Confirmer la fin</button><button className="secondaryLink" disabled={busy} onClick={()=>setConfirmEnd(false)}>Continuer</button></div>:
    <button className="primaryLink" disabled={busy} onClick={()=>setConfirmEnd(true)}>Terminer mon chronomètre</button>}
  </section>}
  {catalogue&&workspace&&<section className="qcmCard objectiveDiagnostic">
   <h2>Choisir une session · {catalogue.track==="external-classic"?"voie classique":"voie SPV"}</h2>
   <p>{catalogue.sets.length} sessions, {catalogue.sets.reduce((sum,s)=>sum+s.parts.length,0)} PDF adaptés à ta voie. Liens vérifiés le 31/12/2026.</p>
   <label>Épreuve<select aria-label="Épreuve des annales" value={selected} disabled={busy||!!confirm} onChange={event=>setFilter(event.target.value)}><option value="all">Les deux épreuves</option><option value="reading">Compréhension documentaire</option><option value={catalogue.track==="external-classic"?"maths":"spv"}>{catalogue.track==="external-classic"?"Mathématiques":"Compétences SPV"}</option></select></label>
   {confirm&&<div className="candidateProgramWarnings" role="group" aria-label="Confirmer le chronomètre">
    <strong>{confirm.year} · {confirm.title} · {confirm.organizer}</strong><p>Ouvre le document et prépare ton support. Le temps démarre uniquement après confirmation, pour 60 minutes ; aucun score ne sera calculé.</p>
    <a href={confirm.url} target="_blank" rel="noreferrer">Ouvrir le sujet officiel (PDF)</a>
    <div className="assessmentActions"><button className="primaryLink" disabled={busy||active} onClick={()=>void refresh({action:"start",preparationId:workspace.preparationId,resourceId:confirm.id})}>Démarrer 60 minutes</button><button className="secondaryLink" disabled={busy} onClick={()=>setConfirm(null)}>Annuler</button></div>
   </div>}
   {catalogue.sets.map(set=><div key={set.id} className="qcmCard">
    <h3>{set.year} · {set.organizer}</h3>
    <p>{set.parts.filter(p=>finishedIds.has(p.id)).length}/2 chronomètre(s) clôturé(s) dans les 30 derniers. Pas une validation de réussite.</p>
    <ul className="weeklySuggestions">{set.parts.filter(p=>selected==="all"||p.part===selected).map(part=><li key={part.id}><strong>{part.title}</strong><p>{part.durationMinutes} min · coefficient réglementaire 1</p><p>{ANNALE_CALCULATOR_LABELS[part.calculator]} (consigne de cette annale).</p>
      <a href={part.url} target="_blank" rel="noreferrer">Sujet officiel (PDF)</a><ContentReportButton target={{kind:"annale",resourceId:part.id}} label="Signaler une erreur ou un lien"/>
      <div className="assessmentActions"><button className="secondaryLink" disabled={busy||active||!!confirm} onClick={()=>setConfirm(part)}>Préparer le chronomètre</button></div>
    </li>)}</ul>
   </div>)}
   <p><a href={catalogue.publisherIndex} target="_blank" rel="noreferrer">Consulter la page officielle CDG AURA</a></p>
  </section>}
  {catalogue&&<section className="qcmCard objectiveDiagnostic"><h2>Notes de cadrage et rapports de jury</h2><p>Documents de préparation et retours des organisateurs. Une note de cadrage est indicative ; un rapport de jury concerne sa session.</p><ul className="weeklySuggestions">{catalogue.references.map(r=><li key={r.id}><a href={r.url} target="_blank" rel="noreferrer">{r.title}</a><ContentReportButton target={{kind:"annale",resourceId:r.id}}/></li>)}</ul></section>}
  {workspace&&<section className="qcmCard objectiveDiagnostic"><h2>Historique · 30 derniers chronomètres</h2>
   {workspace.recent.length===0?<p>Aucun chronomètre clôturé.</p>:<ul className="homeSessions">{workspace.recent.map(s=><li key={s.id}><span>{s.resource.year} · {s.resource.title}<small>{s.resource.organizer} · {s.finishedAt&&date(s.finishedAt)} · {s.status==="expired"?"Temps écoulé":"Arrêt déclaré"}</small></span><strong>{time(Math.floor((Date.parse(s.finishedAt!)-Date.parse(s.startedAt))/1000))}</strong></li>)}</ul>}
   <Link href="/candidat/programme" className="secondaryLink">Renseigner mon programme manuellement</Link>
  </section>}
 </main>;
}
