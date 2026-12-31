"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { TimedPracticeWorkspace } from "@/planning/candidate-timed-practice";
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
      <h1>Examens blancs</h1>
      {error && <div role="alert" className="authError">{error} <button type="button" className="secondaryLink" disabled={busy} onClick={()=>void refresh()}>Actualiser</button></div>}
      {!workspace && !error && <p role="status">Chargement…</p>}
      {workspace && <><h2>Format réglementaire national</h2>
        <ul className="homeSessions">{workspace.availability.official.parts.map(p=><li key={p.title}><span>{p.title}</span><small>{p.durationMinutes} min · coefficient 1</small></li>)}</ul>
        <p><strong>Examen blanc complet : pas encore disponible.</strong> {workspace.availability.official.notice} Consulte les consignes de ton organisateur.</p>
        <p>{workspace.availability.official.sources.map(s=><span key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a><br/></span>)}</p>
      </>}
    </section>
    {workspace && <section className="qcmCard objectiveDiagnostic">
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
        <p style={{whiteSpace:"pre-wrap"}}>{question.prompt}</p>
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
        {result && <><div className="diagnosticReadinessSummary"><strong>{result.scoredQuestions?result.accuracyPercent+"%":"—"}</strong>
          <span>{result.correctAnswers}/{result.scoredQuestions} bonnes réponses · {result.unansweredQuestions} sans réponse</span>
          <small>{result.status==="expired"?"Temps écoulé":"Série remise"} · score pédagogique, pas une note de concours.</small>
          {result.invalidatedQuestions>0 && <small>{result.invalidatedQuestions} question(s) neutralisée(s), hors score.</small>}</div>
          <h3>Correction</h3>
          <ul className="weeklySuggestions">{result.answers.map(q=><li key={q.questionId}><strong style={{whiteSpace:"pre-wrap"}}>{q.prompt}</strong>
            <p>{q.status==="correct"?"Correct":q.status==="incorrect"?"Incorrect":q.status==="invalidated"?"Neutralisée":"Sans réponse"}</p>
            <p>Ton choix : {q.options.find(o=>o.id===q.selectedOptionId)?.text ?? "Aucun"}</p>
            {q.correctOptionId && <p>Réponse attendue : {q.options.find(o=>o.id===q.correctOptionId)?.text}</p>}<p>{q.explanation}</p></li>)}</ul></>}
        {workspace.availability.practice.map(p=><div key={p.subject} className="qcmCard">
          <h3>{p.title}</h3><p>{p.publishedCount} question(s) publiée(s) · {p.available?"série disponible":"banque insuffisante"}</p>
          <ul className="homeSessions">{p.domains.map(d=><li key={d.id}><span>{d.title}</span><small>{d.publishedCount} publiée(s)</small></li>)}</ul>
          <button type="button" className="primaryLink" disabled={busy||!p.available} onClick={()=>void refresh({action:"start",subject:p.subject})}>{result?"Nouvelle série":"Démarrer la série"}</button>
        </div>)}
      </>}
    </section>}
  </main>;
}
