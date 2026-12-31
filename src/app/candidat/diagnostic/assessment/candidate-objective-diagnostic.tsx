"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {INITIAL_BANK_NOTICE} from "@/planning/content-beta";
import {ContentSources} from "../../components/content-sources";
import {ContentReportButton} from "../../components/content-report-button";
import type { CandidateDiagnosticSession } from "@/auth/neon-candidate-diagnostic-session-repository";
import { getTrackPedagogicalCatalog } from "@/planning/catalog";

const endpoint = "/api/candidate/diagnostic/assessment";
async function requestSession(action?: Record<string, string>): Promise<CandidateDiagnosticSession | null> {
  const response = await fetch(endpoint, {
    credentials: "same-origin", cache: "no-store",
    ...(action ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(action) } : {})
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error?.message || "Le diagnostic est momentanément indisponible.");
  return result.data;
}

export function CandidateObjectiveDiagnostic() {
  const [session, setSession] = useState<CandidateDiagnosticSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState("");
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const inFlight = useRef(false);
  useEffect(() => {
    let active = true;
    requestSession().then(result => { if (active) setSession(result); })
      .catch(reason => { if (active) setError(reason.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  const current = session?.questions.find(question => !session.answers.some(answer => answer.questionId === question.questionId));
  const result = session?.result;
  const catalog = session ? getTrackPedagogicalCatalog(session.track) : null;
  const objectiveTitles = new Map(catalog?.domains.flatMap(domain => domain.chapters.flatMap(chapter =>
    chapter.learningObjectiveIds.map((id, i) => [id, chapter.learningObjectives[i]] as const))));
  async function perform(action?: Record<string, string>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setError("");
    try {
      setSession(await requestSession(action));
      setSelected(""); setConfirmAbandon(false);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Réessaie."); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <main className="qcmShell">
    <header className="authTop">
      <Link className="brand" href="/">CAPORAL<span>SPP</span></Link>
      <Link className="backLink" href="/candidat/qcm">Retour à mon espace</Link>
    </header>
    <section className="qcmCard objectiveDiagnostic">
      <p className="eyebrow">ÉVALUATION INITIALE</p>
      <h1>Diagnostic de connaissances</h1>
      <p className="authIntro">Évalue tes connaissances avant de commencer tes révisions. Ce test n'est pas un examen officiel et reste distinct de ta progression aux QCM.</p><p>{INITIAL_BANK_NOTICE}</p>
      {error && <div role="alert" className="authError">{error} <button type="button" className="secondaryLink" onClick={() => void perform()} disabled={busy}>Actualiser</button> <Link href="/connexion">Connexion</Link></div>}
      {loading ? <p role="status">Chargement de ton diagnostic…</p> : session?.status === "active" ? <>
        <div className="assessmentProgress">
          <strong>{session.answers.length} / {session.questions.length} réponses enregistrées</strong>
          <progress aria-label="Progression du diagnostic" value={session.answers.length} max={session.questions.length} />
          <small>Tu peux quitter cette page et reprendre tes réponses plus tard.</small>
        </div>
        {current ? <>
          <h2>{current.prompt}</h2><ContentReportButton key={session.id+":"+current.questionId} target={{kind:"diagnostic-question",sessionId:session.id,questionId:current.questionId}}/>
          <div className="qcmOptions" role="group" aria-label="Choisir une réponse">
            {current.options.map((option, i) => <button key={option.id} type="button" className={"qcmOption" + (selected === option.id ? " selected" : "")}
              disabled={busy} aria-pressed={selected === option.id} onClick={() => setSelected(option.id)}><span>{String.fromCharCode(65 + i)}</span>{option.text}</button>)}
          </div>
          <p className="onboardingHint">Une réponse validée ne peut plus être modifiée. Les résultats restent masqués pendant le diagnostic.</p>
          <button type="button" className="primaryLink" disabled={!selected || busy} onClick={() => void perform({ action: "answer", sessionId: session.id, questionId: current.questionId, selectedOptionId: selected })}>{busy ? "Enregistrement…" : "Valider ma réponse"}</button>
        </> : <>
          <h2>Toutes les réponses sont enregistrées</h2>
          <button type="button" className="primaryLink" disabled={busy} onClick={() => void perform({ action: "complete", sessionId: session.id })}>Voir mon bilan</button>
        </>}
        <div className="assessmentActions">{confirmAbandon ? <>
          <p>Abandonner ce diagnostic ? Il ne sera plus possible de reprendre ses réponses.</p>
          <button className="secondaryLink" type="button" disabled={busy} onClick={() => void perform({ action: "abandon", sessionId: session.id })}>Confirmer l'abandon</button>
          <button className="secondaryLink" type="button" disabled={busy} onClick={() => setConfirmAbandon(false)}>Continuer le test</button>
        </> : <button className="secondaryLink" type="button" disabled={busy} onClick={() => setConfirmAbandon(true)}>Abandonner le diagnostic</button>}</div>
      </> : result && session?.status === "completed" ? <>
        <div className="diagnosticReadinessSummary"><strong>{result.accuracyPercent}%</strong><span>{result.correctAnswers} bonnes réponses sur {result.totalQuestions}</span><small>{result.notice}</small></div>
        <h2>Bilan par objectif</h2>
        <ul className="assessmentResults">
          {[...result.objectives].sort((a,b) => a.accuracyPercent - b.accuracyPercent || a.objectiveId.localeCompare(b.objectiveId)).map(item =>
            <li key={item.objectiveId}><span><strong>{objectiveTitles.get(item.objectiveId) ?? item.objectiveId}</strong><small>{item.evidence === "insufficient" ? "Indication fragile : moins de deux réponses" : "Indication initiale"}</small></span><strong>{item.correctCount}/{item.answeredCount}</strong></li>)}
        </ul>
        <div className="diagnosticReadinessLinks"><Link className="primaryLink" href="/candidat/programme">Consulter mon programme</Link><button className="secondaryLink" disabled={busy} type="button" onClick={() => void perform({ action: "start" })}>Refaire un diagnostic</button></div>
        <details><summary>Signaler une question du diagnostic</summary>{session.questions.map(q=><div key={q.questionId} className="qcmCard"><p>{q.prompt}</p><ContentSources sources={session.questionSources?.[q.questionId]} label="Sources de cette question"/><ContentReportButton target={{kind:"diagnostic-question",sessionId:session.id,questionId:q.questionId}}/></div>)}</details>
        <p className="onboardingHint">{session.preparationId && session.catalogVersion
          ? "Les résultats peuvent guider les priorités de ta prochaine proposition, en complément de l’auto-positionnement. Ton planning actif reste inchangé tant que tu n’as pas approuvé la proposition."
          : "Ce diagnostic a été réalisé avant la liaison à une préparation. Tu peux conserver ton bilan ; refais un diagnostic pour orienter une nouvelle proposition."}</p>
      </> : <>
        <p>Le diagnostic est accessible uniquement si la banque de questions diffusées couvre les chapitres et objectifs de ta voie.</p>
        <div className="diagnosticReadinessLinks">
          <button className="primaryLink" disabled={busy} type="button" onClick={() => void perform({ action: "start" })}>{busy ? "Préparation…" : "Commencer le diagnostic"}</button>
          <Link className="secondaryLink" href="/candidat/diagnostic/readiness">Vérifier la couverture</Link>
          <Link className="secondaryLink" href="/candidat/diagnostic">Faire mon auto-positionnement</Link>
        </div>
      </>}
    </section>
  </main>;
}
