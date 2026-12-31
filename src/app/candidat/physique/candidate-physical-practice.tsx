"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ContentReportButton} from "../components/content-report-button";
import {useRouter} from "next/navigation";
import {physicalMeasureLabel,type PhysicalKind,type PhysicalWorkspace} from "@/planning/physical-practice";
import {PhysicalAgenda} from "./physical-agenda";
import type {PhysicalAction} from "@/auth/neon-candidate-physical-practice-repository";

const endpoint="/api/candidate/physical-practice";
const titles:Record<PhysicalKind,string>={swim:"50 m nage libre",ppa:"Parcours professionnel adapté","luc-leger":"Luc Léger"};
function formatDate(s:string){return new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium"}).format(new Date(s+"T12:00:00"))}
export function CandidatePhysicalPractice(){
  const router=useRouter();
  const [workspace,setWorkspace]=useState<PhysicalWorkspace|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [kind,setKind]=useState<PhysicalKind>("swim"),[performedOn,setPerformedOn]=useState(""),[a,setA]=useState(""),[b,setB]=useState("0");
  const inFlight=useRef(false),scopeRef=useRef<string|null>(null);
  const refresh=useCallback(async(action?:PhysicalAction)=>{
    if(inFlight.current)return false;
    inFlight.current=true;setBusy(true);setError("");setNotice("");
    try{
      const response=await fetch(endpoint,{cache:"no-store",credentials:"same-origin",...(action?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(action)}:{})});
      if(response.status===401){router.replace("/connexion");return false}
      const payload=await response.json();if(!response.ok)throw new Error(payload.error?.message??"Réessaie.");
      const next=payload.data as PhysicalWorkspace;
      setWorkspace(next);
      if(scopeRef.current!==next.preparationId){scopeRef.current=next.preparationId;setPerformedOn(next.today);setKind("swim");setA("");setB("0");}
      else setPerformedOn(d=>d||next.today);
      if(action?.action==="record"){setA("");setB("0");setNotice("Mesure enregistrée.");}
      if(action?.action==="set-enabled")setNotice(next.enabled?"Suivi physique activé.":"Suivi physique désactivé ; les mesures et créneaux restent conservés.");
      if(action?.action==="agenda-create"||action?.action==="agenda-edit"||action?.action==="agenda-status")setNotice("Agenda physique enregistré.");
      return true;
    }catch(e){setError(e instanceof Error?e.message:"Connexion interrompue. Actualise.");return false}
    finally{inFlight.current=false;setBusy(false)}
  },[router]);
  useEffect(()=>{void refresh()},[refresh]);
  const numberA=Number(a),numberB=kind==="swim"?0:Number(b);
  const valid=a!==""&&(kind==="swim"||b!=="")&&Number.isSafeInteger(numberA)&&Number.isSafeInteger(numberB)
    &&(kind==="swim"?numberA>=10&&numberA<=600:kind==="ppa"?numberA>=0&&numberA<=5&&numberB>=0&&numberB<=15&&(numberA===5||numberB===0):numberA>=0&&numberA<=25&&numberB>=0&&numberB<=59);
  return <main className="qcmShell">
    <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><Link href="/candidat" className="backLink">Mon espace</Link></header>
    <section className="qcmCard objectiveDiagnostic">
      <p className="eyebrow">PRÉADMISSION · MODULE FACULTATIF</p><h1>Préparation physique</h1>
      <p>Consulte le format des épreuves et suis tes mesures déjà réalisées. Le suivi est indépendant du programme de révision et ne constitue ni une note officielle ni une évaluation médicale.</p>
      {error&&<div role="alert" className="authError">{error} <button type="button" className="secondaryLink" disabled={busy} onClick={()=>void refresh()}>Actualiser</button></div>}
      {notice&&<p role="status">{notice}</p>}
      {!workspace&&!error&&<p role="status">Chargement…</p>}
      {workspace&&<><h2>Mon suivi physique</h2><p>{workspace.enabled?"Activé":"Désactivé"} · {workspace.track==="external-classic"?"Voie classique":"Voie SPV"}</p>
        <button type="button" className={workspace.enabled?"secondaryLink":"primaryLink"} disabled={busy} onClick={()=>void refresh({action:"set-enabled",preparationId:workspace.preparationId,expectedVersion:workspace.version,enabled:!workspace.enabled})}>{workspace.enabled?"Désactiver le suivi physique":"Activer le suivi physique"}</button>
        {!workspace.enabled&&<p>Tu peux consulter les règles sans activer le suivi. Aucune nouvelle mesure ou séance physique n'est enregistrée quand il est désactivé ; tes données précédentes restent conservées.</p>}
      </>}
    </section>
    {workspace&&<section className="qcmCard objectiveDiagnostic">
      <h2>Les trois épreuves nationales</h2>
      <ol className="weeklySuggestions">{workspace.format.events.map(e=><li key={e.kind}><strong>{e.title}</strong><p>{e.description}</p><ContentReportButton target={{kind:"physical-format",resourceId:e.kind}}/></li>)}</ol>
      <p>{workspace.format.notice}</p><ContentReportButton target={{kind:"physical-format",resourceId:"format"}} label="Signaler une erreur dans les règles nationales"/><p>Références réglementaires vérifiées le 31/12/2026 :</p>
      <ul className="weeklySuggestions">{workspace.format.sources.map(s=><li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ul>
      <h3>S'entraîner en sécurité</h3>
      <p>Travaille progressivement selon ton niveau, avec récupération. Pour un parcours chargé, un test intense ou la natation chronométrée, fais-toi encadrer par un professionnel qualifié. Nage en bassin surveillé, sans apnée ni épreuve maximale en solitaire. Arrête-toi si tu te sens mal ou si une douleur apparaît.</p>
    </section>}
    {workspace?.enabled&&<>
      <PhysicalAgenda key={workspace.preparationId} workspace={workspace} busy={busy} onAction={refresh}/>
      <section className="qcmCard objectiveDiagnostic">
        <h2>Mes dernières mesures</h2>
        <div className="candidateProgramStats">{workspace.format.events.map(e=>{const m=workspace.latest.find(x=>x.kind===e.kind);return <div key={e.kind}><span>{titles[e.kind]}</span><strong>{m?physicalMeasureLabel(m):"—"}</strong><small>{m?formatDate(m.performedOn):"Pas de mesure"}</small></div>})}</div>
        <p>Les conditions d'entraînement peuvent différer de celles du concours. Compare uniquement des séances réalisées dans des conditions similaires.</p>
      </section>
      <section className="qcmCard objectiveDiagnostic">
        <h2>Ajouter un résultat réalisé</h2>
        <form className="authForm" onSubmit={event=>{event.preventDefault();if(!valid||!performedOn||performedOn>workspace.today)return;void refresh({action:"record",preparationId:workspace.preparationId,measure:{kind,performedOn,valueA:numberA,valueB:numberB}})}}>
          <label>Épreuve<select value={kind} onChange={event=>{setKind(event.target.value as PhysicalKind);setA("");setB("0")}} disabled={busy}>{Object.entries(titles).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
          <label>Date de mesure<input type="date" required min="1900-01-01" max={workspace.today} value={performedOn} onChange={event=>setPerformedOn(event.target.value)} disabled={busy}/></label>
          {kind==="swim"?<label>Temps sur 50 m (secondes)<input type="number" required min={10} max={600} step={1} value={a} onChange={event=>setA(event.target.value)} disabled={busy}/><small>10 à 600 secondes entières (borne de saisie, pas un seuil officiel).</small></label>:
            kind==="ppa"?<>
              <label>Étapes initiales réalisées (0 à 5)<input type="number" required min={0} max={5} step={1} value={a} onChange={event=>{setA(event.target.value);if(Number(event.target.value)!==5)setB("0")}} disabled={busy}/></label>
              <label>Longueurs de 18 m à la dernière étape (0 à 15)<input type="number" required min={0} max={15} step={1} value={b} onChange={event=>setB(event.target.value)} disabled={busy||numberA!==5}/><small>Renseigne cette partie seulement après les cinq premières étapes.</small></label>
            </>:<>
              <label>Palier indiqué (0 à 25)<input type="number" required min={0} max={25} step={1} value={a} onChange={event=>setA(event.target.value)} disabled={busy}/></label>
              <label>Secondes dans le palier (0 à 59)<input type="number" required min={0} max={59} step={1} value={b} onChange={event=>setB(event.target.value)} disabled={busy}/></label>
            </>}
          <button type="submit" className="primaryLink" disabled={busy||!valid||!performedOn||performedOn>workspace.today}>Enregistrer la mesure</button>
        </form>
        <p>Les limites de saisie ne correspondent pas à une validation du concours. Aucune note ni prédiction de réussite ne sont calculées.</p>
      </section>
      <section className="qcmCard objectiveDiagnostic"><h2>Historique · 30 dernières mesures</h2>
        {workspace.recent.length===0?<p>Aucun résultat enregistré dans cette préparation.</p>:<ul className="homeSessions">{workspace.recent.map(m=><li key={m.id}><span>{titles[m.kind]}<small>{formatDate(m.performedOn)}</small></span><strong>{physicalMeasureLabel(m)}</strong></li>)}</ul>}
      </section>
    </>}
  </main>;
}
