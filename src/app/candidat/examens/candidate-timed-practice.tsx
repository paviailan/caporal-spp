"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {INITIAL_BANK_NOTICE} from "@/planning/content-beta";
import {ContentReportButton} from "../components/content-report-button";
import { useRouter } from "next/navigation";
import type { TimedPracticeWorkspace } from "@/planning/candidate-timed-practice";
import { TimedPracticeCorrection } from "./timed-practice-correction";
import { TimedPracticeHistory } from "./timed-practice-history";
import type { TimedPracticeAction } from "@/auth/neon-candidate-timed-practice-repository";

const endpoint = "/api/candidate/timed-practice";
export function CandidateTimedPractice() {
  const router = useRouter();
  const [workspace,setWorkspace] = useState<TimedPracticeWorkspace | null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [index,setIndex] = useState(0);
  const [confirmSubmit,setConfirmSubmit] = useState(false);
  const [remaining,setRemaining] = useState(0);
  const inFlight = useRef(false);
  const asOf = useRef({ receivedAt: 0, seconds: 0 });
  const session = workspace?.current?.session;
  const active = session?.status === "in-progress";
  const questions = session?.parts[0]?.questions ?? [];
  const question = questions[index] ?? questions[0];
  const result = workspace?.current?.result;
  const answered = workspace?.current?.progress.answeredCount ?? 0;
  const refresh = useCallback(async (action?: TimedPracticeAction) => {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError("");
    try {
      const response = await fetch(endpoint,{ cache:"no-store", credentials:"same-origin", ...(action ? {
        method:"POST", headers:{"content-type":"application/json"}, body:JSON.stringify(action)
      } : {}) });
      if (response.status === 401) { router.replace("/connexion"); return; }
      const body = await response.json();
      if (!response.ok) throw new Error(body.error?.message ?? "Réessaie.");
      const next = body.data as TimedPracticeWorkspace;
      const seconds = next.current?.progress.remainingSecondsOverall ?? 0;
      asOf.current = { receivedAt: performance.now(), seconds };
      setRemaining(seconds); setWorkspace(next);
      if (action?.action === "start") setIndex(0);
      setConfirmSubmit(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Connexion interrompue. Actualise."); }
    finally { inFlight.current = false; setBusy(false); }
  }, [router]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      const time = Math.max(0, asOf.current.seconds - Math.floor((performance.now()-asOf.current.receivedAt)/1000));
      setRemaining(time);
      if (time === 0 && !inFlight.current && !error) void refresh();
    },500);
    const onVisible = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange",onVisible); };
  },[active,error,refresh]);
  return <main className="qcmShell">
    <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><Link href="/candidat" className="backLink">Mon espace</Link></header>
    <section className="qcmCard">
      <p className="eyebrow">SE PRÉPARER AUX ÉCRITS</p>
      <h1>Examens blancs</h1><p>{INITIAL_BANK_NOTICE}</p><Link href="/candidat/contenus-provisoires" className="secondaryLink">Contenus provisoires (bêta)</Link>
      {error && <div role="alert" className="authError">{error} <button type="button" className="secondaryLink" disabled={busy} onClick={()=>void refresh()}>Actualiser</button></div>}
      {!workspace && !error && <p role="status">Chargement…</p>}
      {workspace && <><h2>Format réglementaire national</h2>
        <ul className="homeSessions">{workspace.availability.official.parts.map(p=><li key={p.title}><span>{p.title}</span><small>{p.durationMinutes} min · coefficient 1</small></li>)}</ul>
        <p><a className="secondaryLink" href="#historique">Voir mon historique</a></p>
        <p>Les sujets blancs originaux complets, les annales officielles et les séries de 15 minutes sont trois entraînements distincts. Consulte les consignes de ton organisateur.</p>
        <p><Link className="primaryLink" href="/candidat/contenus-provisoires/sujets-blancs">Sujets blancs provisoires · correction interactive</Link></p><p><Link className="secondaryLink" href="/candidat/sujets-blancs">Sujets blancs validés</Link></p>
        <p><Link className="primaryLink" href="/candidat/annales">Annales officielles et entraînement de 60 min</Link></p>
        <p>{workspace.availability.official.sources.map(s=><span key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a><br/></span>)}</p>
      </>}
    </section>
    {workspace && <section className="qcmCard objectiveDiagnostic" id="serie">
      <p className="eyebrow">ENTRAÎNEMENT NON OFFICIEL</p><h2>Série chronométrée</h2>
      <p>10 questions, 15 minutes. Pas de note officielle ni de modification automatique de ton programme. La correction est accessible uniquement après remise ou expiration.</p>
      {active && session && question ? <>
        <div className="assessmentProgress">
          <strong role="timer" aria-label="Temps restant">{Math.floor(remaining/60)}:{String(remaining%60).padStart(2,"0")}</strong>
          <strong>{answered}/{questions.length} réponses enregistrées</strong>
          <progress aria-label="Questions répondues" value={answered} max={questions.length}/>
          <small>Le temps continue même si tu quittes la page. Tu peux modifier tes choix avant la fin.</small>
        </div>
        <h3>Question {index+1}/{questions.length}</h3>
        <p style={{whiteSpace:"pre-wrap"}}>{question.prompt}</p><ContentReportButton key={session.id+":"+question.id} target={{kind:"timed-question",sessionId:session.id,questionId:question.id}}/>
        <div className="qcmOptions" role="group" aria-label="Choisir une réponse">
          {question.options.map((o,i)=><button key={o.id} type="button" className={"qcmOption"+(session.answers[question.id]===o.id?" selected":"")}
            aria-pressed={session.answers[question.id]===o.id} disabled={busy||remaining===0}
            onClick={()=>void refresh({action:"answer",sessionId:session.id,questionId:question.id,selectedOptionId:o.id})}><span>{String.fromCharCode(65+i)}</span>{o.text}</button>)}
        </div>
        <div className="assessmentActions">
          <button type="button" className="secondaryLink" disabled={busy||index===0} onClick={()=>setIndex(i=>i-1)}>Précédente</button>
          <button type="button" className="secondaryLink" disabled={busy||index===questions.length-1} onClick={()=>setIndex(i=>i+1)}>Suivante</button>
        </div>
        <div className="assessmentActions" aria-label="Naviguer entre les questions">
          {questions.map((q,i)=><button key={q.id} type="button" className="secondaryLink" aria-current={index===i?"step":undefined}
            aria-label={`Question ${i+1}, ${session.answers[q.id]?"répondue":"non répondue"}`} disabled={busy} onClick={()=>setIndex(i)}>{i+1}{session.answers[q.id]?" ✓":""}</button>)}
        </div>
        {confirmSubmit ? <div className="assessmentActions"><p>Remettre définitivement cette série ? {questions.length-answered} question(s) sans réponse.</p>
          <button type="button" className="primaryLink" disabled={busy} onClick={()=>void refresh({action:"submit",sessionId:session.id})}>Confirmer la remise</button>
          <button type="button" className="secondaryLink" disabled={busy} onClick={()=>setConfirmSubmit(false)}>Continuer</button></div>
          :<button type="button" className="primaryLink" disabled={busy||remaining===0} onClick={()=>setConfirmSubmit(true)}>Remettre ma série</button>}
        {remaining===0 && <p role="status">Temps écoulé. Récupération du bilan enregistré par le serveur…</p>}
      </>:<>
        {result && <TimedPracticeCorrection result={result}/>}
        {workspace.availability.practice.map(p=><div key={p.subject} className="qcmCard">
          <h3>{p.title}</h3><p>{p.publishedCount} question(s) publiée(s) · {p.available?"série disponible":"banque insuffisante"}</p>
          <ul className="homeSessions">{p.domains.map(d=><li key={d.id}><span>{d.title}</span><small>{d.publishedCount} publiée(s)</small></li>)}</ul>
          <button type="button" className="primaryLink" disabled={busy||!p.available} onClick={()=>void refresh({action:"start",subject:p.subject})}>{result?"Nouvelle série":"Démarrer la série"}</button>
        </div>)}
      </>}
    </section>}
    {workspace && <TimedPracticeHistory revision={workspace.availability.track+":"+(result?.sessionId??(active?"active":"none"))} active={active}/>}
  </main>;
}
