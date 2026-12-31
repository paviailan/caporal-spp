"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ContentReportButton} from "../components/content-report-button";
import {useRouter} from "next/navigation";
import {ORAL_CRITERIA,type OralAssessment,type OralLevel,type OralWorkspace,type OralTopicId} from "@/planning/oral-practice";
import type {OralAction} from "@/auth/neon-candidate-oral-practice-repository";
const endpoint="/api/candidate/oral-practice";
const levels:Record<OralLevel,string>={"work-on":"À travailler","developing":"En progression","comfortable":"À l'aise"};
function displayTime(n:number){return `${Math.floor(n/60)}:${String(n%60).padStart(2,"0")}`}
function formatDate(s:string){return new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium",timeStyle:"short"}).format(new Date(s))}
export function CandidateOralPractice({preferredTopicId}:{preferredTopicId?:OralTopicId}){
  const router=useRouter();
  const [workspace,setWorkspace]=useState<OralWorkspace|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [remaining,setRemaining]=useState(0),[phaseRemaining,setPhaseRemaining]=useState(0);
  const [confirm,setConfirm]=useState(false),[assessment,setAssessment]=useState<Partial<OralAssessment>>({});
  const inFlight=useRef(false),asOf=useRef({receivedAt:0,remaining:0,phase:0});
  const current=workspace?.current,session=current?.session,active=session?.status==="in-progress";
  const refresh=useCallback(async(action?:OralAction)=>{
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setError("");
    try{
      const response=await fetch(endpoint,{cache:"no-store",credentials:"same-origin",...(action?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(action)}:{})});
      if(response.status===401){router.replace("/connexion");return}
      const payload=await response.json();if(!response.ok)throw new Error(payload.error?.message??"Réessaie.");
      const next=payload.data as OralWorkspace;
      asOf.current={receivedAt:performance.now(),remaining:next.current?.remainingSeconds??0,phase:next.current?.phaseRemainingSeconds??0};
      setWorkspace(next);setRemaining(asOf.current.remaining);setPhaseRemaining(asOf.current.phase);setConfirm(false);
      if(action?.action==="start")setAssessment({});
    }catch(e){setError(e instanceof Error?e.message:"Connexion interrompue. Actualise.")}
    finally{inFlight.current=false;setBusy(false)}
  },[router]);
  useEffect(()=>{void refresh()},[refresh]);
  useEffect(()=>{
    if(!active)return;
    const tick=()=>{const elapsed=Math.floor((performance.now()-asOf.current.receivedAt)/1000);
      const n=Math.max(0,asOf.current.remaining-elapsed),p=Math.max(0,asOf.current.phase-elapsed);
      setRemaining(n);setPhaseRemaining(p);
      if((n===0||p===0)&&!inFlight.current&&!error)void refresh();
    };
    const timer=window.setInterval(tick,500);
    const onVisible=()=>{if(!document.hidden)void refresh()};
    document.addEventListener("visibilitychange",onVisible);
    return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",onVisible)};
  },[active,error,refresh]);
  const suggested=workspace?.topics.find(topic=>topic.id===preferredTopicId);
  const orderedTopics=workspace? (suggested?[suggested,...workspace.topics.filter(topic=>topic.id!==suggested.id)]:workspace.topics):[];
  const complete=ORAL_CRITERIA.every(c=>assessment[c.id]!==undefined);
  return <main className="qcmShell">
    <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><Link href="/candidat" className="backLink">Mon espace</Link></header>
    <section className="qcmCard objectiveDiagnostic">
      <p className="eyebrow">ADMISSION · PRÉPARATION</p><h1>Préparer mon oral</h1>
      {workspace&&<><h2>Le format réglementaire</h2><p>{workspace.format.durationMinutes} minutes d'entretien individuel, avec une présentation de {workspace.format.presentationMaxMinutes} minutes au plus. Coefficient {workspace.format.coefficient}. Le jury s'appuie sur une fiche individuelle.</p>
        <p>{workspace.format.purpose} Consulte également les instructions de ton organisateur.</p>
        <a href={workspace.format.source.url} target="_blank" rel="noreferrer">Décret du 30 novembre 2020, article 4</a><ContentReportButton target={{kind:"oral-topic",resourceId:"format"}}/></>}
      <p>Cette simulation est un entraînement autonome. Aucun audio n'est enregistré, aucune IA n'évalue ta voix, aucun score de jury n'est calculé.</p>
      {error&&<div role="alert" className="authError">{error} <button type="button" className="secondaryLink" disabled={busy} onClick={()=>void refresh()}>Actualiser</button></div>}
      {!workspace&&!error&&<p role="status">Chargement…</p>}
    </section>
    {workspace&&<section className="qcmCard objectiveDiagnostic" id="simulation">
      <p className="eyebrow">SIMULATION GUIDÉE NON OFFICIELLE</p>
      {active&&current&&session?<>
        <h2>{session.topic.title}</h2><ContentReportButton key={session.topic.id} target={{kind:"oral-topic",resourceId:session.topic.id}}/>{suggested&&suggested.id!==session.topic.id&&<p role="status">Une simulation est déjà en cours. Le thème prévu ({suggested.title}) reste accessible ensuite ; aucun changement automatique.</p>}<div className="assessmentProgress">
          <strong role="timer" aria-label="Temps total restant">{displayTime(remaining)}</strong><small>Temps total restant</small>
          <strong>{current.phase==="presentation"?"Présentation":"Entretien guidé"} · {displayTime(phaseRemaining)}</strong>
          <progress aria-label="Temps écoulé" value={workspace.format.durationMinutes*60-remaining} max={workspace.format.durationMinutes*60}/>
          <small>Le temps continue si tu quittes la page. Ta séance reste disponible après reconnexion.</small>
        </div>
        {current.phase==="presentation"?<>
          <h3>Présente-toi à voix haute</h3><p>Prépare ton parcours, tes motivations et deux exemples significatifs. Ne dépasse pas cinq minutes. Tu peux écourter la présentation pour garder davantage de temps d'entretien.</p>
          <button type="button" className="primaryLink" disabled={busy||phaseRemaining===0} onClick={()=>void refresh({action:"end-presentation",sessionId:session.id})}>Terminer ma présentation</button>
        </>:<>
          <h3>Questions d'entraînement</h3><p>Réponds à voix haute, seul ou avec une personne qui joue le rôle du jury. Les questions sont des exemples pédagogiques, pas des questions officielles.</p>
          <ol className="weeklySuggestions">{session.topic.prompts.map((prompt,i)=><li key={i}>{prompt}</li>)}</ol>
        </>}
        {confirm?<div className="assessmentActions"><p>Terminer la séance maintenant ? Tu pourras ensuite t'auto-évaluer.</p><button className="primaryLink" disabled={busy} onClick={()=>void refresh({action:"submit",sessionId:session.id})}>Confirmer la fin</button><button className="secondaryLink" disabled={busy} onClick={()=>setConfirm(false)}>Continuer</button></div>:
          <button className="secondaryLink" disabled={busy||remaining===0} onClick={()=>setConfirm(true)}>Terminer la simulation</button>}
      </>:<>
        {session&&<><h2>Dernière simulation : {session.topic.title}</h2>
          <p>{session.status==="expired"?"Temps écoulé":"Séance terminée"} · {session.finishedAt&&formatDate(session.finishedAt)}</p>
          <h3>Mon auto-évaluation</h3><p>Ce bilan repose uniquement sur ton ressenti, pas sur une notation officielle. Renseigne tes quatre axes sans saisir de données personnelles.</p>
          {session.assessment?<ul className="weeklySuggestions">{ORAL_CRITERIA.map(c=><li key={c.id}><strong>{c.title} : {levels[session.assessment![c.id]]}</strong><p>{c.tip}</p><ContentReportButton target={{kind:"oral-topic",resourceId:c.id}}/></li>)}</ul>:
            <><div className="qcmOptions">{ORAL_CRITERIA.map(c=><label key={c.id}><strong>{c.title}</strong><p>{c.question}</p><select aria-label={c.title} value={assessment[c.id]??""} onChange={event=>setAssessment(previous=>({...previous,[c.id]:event.target.value as OralLevel}))}><option value="">Choisir un niveau</option>{Object.entries(levels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select><small>{c.tip}</small></label>)}</div>
            <button type="button" className="primaryLink" disabled={busy||!complete} onClick={()=>void refresh({action:"assess",sessionId:session.id,assessment:assessment as OralAssessment})}>Enregistrer mon auto-évaluation</button></>}
        </>}
        <h2>Choisir un thème</h2><p>15 minutes au total. Le chronomètre commence dès que tu démarres.</p>
        {session&&!session.assessment&&<small>Tu peux aussi passer l'auto-évaluation et commencer une autre séance.</small>}
        {orderedTopics.map(topic=><div key={topic.id} className="qcmCard">{topic.id===suggested?.id&&<p className="eyebrow">THÈME PRÉVU AU PLANNING</p>}<h3>{topic.title}</h3><p>Présentation puis quatre questions d'entretien guidé.</p><ContentReportButton target={{kind:"oral-topic",resourceId:topic.id}}/><button type="button" className="primaryLink" disabled={busy} onClick={()=>void refresh({action:"start",topicId:topic.id})}>Démarrer : {topic.title}</button></div>)}
      </>}
    </section>}
    {workspace&&<section className="qcmCard objectiveDiagnostic"><h2>Dernières simulations</h2>
      {workspace.recent.length===0?<p>Aucune simulation terminée dans cette préparation.</p>:<ul className="weeklySuggestions">{workspace.recent.map(r=><li key={r.id}><strong>{r.topicTitle}</strong><small>{r.finishedAt&&formatDate(r.finishedAt)} · {r.status==="expired"?"Temps écoulé":"Terminée"}</small>{r.assessment?<p>{ORAL_CRITERIA.map(c=>c.title+" : "+levels[r.assessment![c.id]]).join(" · ")}</p>:<p>Auto-évaluation non renseignée.</p>}</li>)}</ul>}
      <p>Les résultats déclarés ne changent ni tes QCM, ni ton diagnostic, ni ton planning. Consigne la séance réalisée dans ton programme manuellement.</p>
    </section>}
  </main>;
}
