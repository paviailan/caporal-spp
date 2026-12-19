"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { authClient } from "@/auth/auth-client";

type Track = "external-classic" | "external-spv";
type IssuedQuestion = {
  deliveryId: string;
  issuedAt: string;
  question: {
    id: string; version: number; track: Track; domainId: string; chapterId: string;
    learningObjectiveId: string; prompt: string;
    options: { id: string; text: string }[];
    difficulty: number; estimatedSeconds: number;
  };
};
type AnswerResult = {
  correct: boolean;
  correction: { correctOptionId: string; explanation: string };
};

const reportCategories = [
  ["incorrect-answer", "Réponse ou corrigé incorrect"],
  ["ambiguous-wording", "Énoncé ambigu"],
  ["multiple-valid-answers", "Plusieurs réponses possibles"],
  ["outdated-reference", "Référence obsolète"],
  ["incorrect-explanation", "Explication incorrecte"],
  ["calculation-error", "Erreur de calcul"],
  ["other", "Autre problème"]
] as const;

async function requestJson<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...init.headers },
    credentials: "same-origin"
  });
  const payload = await response.json().catch(() => null) as
    | { data?: T; error?: { message?: string } }
    | null;
  if (!response.ok) {
    if (response.status === 401) throw new Error("Ta session a expiré. Reconnecte-toi pour continuer.");
    throw new Error(payload?.error?.message || "Une erreur est survenue. Réessaie.");
  }
  return payload?.data as T;
}

export function CandidateQcmWorkspace() {
  const { data: session, isPending, error: sessionError } = authClient.useSession();
  const [track, setTrack] = useState<Track>("external-classic");
  const [sessionId, setSessionId] = useState("");
  const [issued, setIssued] = useState<IssuedQuestion | null>(null);
  const [selected, setSelected] = useState("");
  const [answer, setAnswer] = useState<AnswerResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportCategory, setReportCategory] = useState<(typeof reportCategories)[number][0]>("incorrect-answer");
  const [reportDescription, setReportDescription] = useState("");
  const [suggestedAnswer, setSuggestedAnswer] = useState("");
  const [reportSent, setReportSent] = useState(false);

  async function startSession() {
    setLoading(true); setMessage("");
    try {
      const result = await requestJson<{ id: string }>("/api/practice-sessions", {
        method: "POST", body: JSON.stringify({ track })
      });
      setSessionId(result.id);
      setIssued(null); setSelected(""); setAnswer(null);
      await loadNextQuestion(result.id);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Impossible de démarrer la séance.");
    } finally { setLoading(false); }
  }

  async function loadNextQuestion(id = sessionId) {
    if (!id) return;
    setLoading(true); setMessage("");
    try {
      const result = await requestJson<IssuedQuestion | { question: null; message: string }>(
        `/api/practice-sessions/${encodeURIComponent(id)}/questions/next`,
        { method: "POST", body: JSON.stringify({}) }
      );
      if ("question" in result && result.question === null) {
        setIssued(null);
        setMessage((result as { question: null; message: string }).message || "Aucune question supplémentaire n'est disponible.");
      } else {
        setIssued(result as IssuedQuestion);
      }
      setSelected(""); setAnswer(null); setReportOpen(false); setReportSent(false);
      setReportDescription(""); setSuggestedAnswer("");
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Impossible de charger une question.");
    } finally { setLoading(false); }
  }

  async function submitAnswer() {
    if (!sessionId || !issued || !selected || loading) return;
    setLoading(true); setMessage("");
    try {
      const result = await requestJson<AnswerResult>(`/api/practice-sessions/${encodeURIComponent(sessionId)}/answers`, {
        method: "POST",
        body: JSON.stringify({
          deliveryId: issued.deliveryId,
          selectedOptionId: selected,
          idempotencyKey: crypto.randomUUID()
        })
      });
      setAnswer(result);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Impossible d'enregistrer la réponse.");
    } finally { setLoading(false); }
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sessionId || !issued || !reportDescription.trim() || loading) return;
    setLoading(true); setMessage("");
    try {
      await requestJson(`/api/practice-sessions/${encodeURIComponent(sessionId)}/questions/${encodeURIComponent(issued.deliveryId)}/reports`, {
        method: "POST",
        body: JSON.stringify({
          category: reportCategory,
          description: reportDescription.trim(),
          ...(suggestedAnswer.trim() ? { suggestedAnswer: suggestedAnswer.trim() } : {})
        })
      });
      setReportSent(true);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Impossible d'envoyer le signalement.");
    } finally { setLoading(false); }
  }

  async function signOut() {
    await authClient.signOut();
    setSessionId(""); setIssued(null); setAnswer(null);
  }

  if (isPending) return <main className="authShell"><p>Vérification de ta session…</p></main>;
  if (!session) return (
    <main className="authShell">
      <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><Link className="backLink" href="/">← Accueil</Link></header>
      <section className="authPanel">
        <p className="eyebrow">ENTRAÎNEMENT QCM</p><h1>Connecte-toi pour commencer.</h1>
        <p className="authIntro">{sessionError ? "La session n'a pas pu être vérifiée." : "Tes séances et tes réponses seront associées à ton compte candidat."}</p>
        <Link className="primaryLink authSubmit" href="/connexion">Connexion / Inscription</Link>
      </section>
    </main>
  );

  return (
    <main className="qcmShell">
      <header className="authTop">
        <Link className="brand" href="/">CAPORAL<span>SPP</span></Link>
        <div className="qcmUser"><span>{session.user.name || session.user.email}</span><button type="button" onClick={signOut}>Déconnexion</button></div>
      </header>
      <section className="qcmIntro">
        <p className="eyebrow">ESPACE CANDIDAT · ENTRAÎNEMENT</p>
        <h1>À toi de jouer.</h1>
        <p>Les questions sont sélectionnées dans la banque publiée correspondant à ton parcours. Le corrigé reste caché jusqu'à la validation de ta réponse.</p>
      </section>
      {!sessionId ? (
        <section className="qcmCard">
          <h2>Démarrer une séance</h2>
          <label htmlFor="qcm-track">Ton parcours</label>
          <select id="qcm-track" value={track} onChange={event => setTrack(event.target.value as Track)}>
            <option value="external-classic">Concours externe classique</option>
            <option value="external-spv">Concours externe réservé aux SPV</option>
          </select>
          <button className="primaryLink qcmAction" type="button" onClick={startSession} disabled={loading}>{loading ? "Préparation…" : "Commencer"}</button>
        </section>
      ) : (
        <section className="qcmCard">
          <div className="qcmSessionHead"><div><p className="eyebrow">SESSION EN COURS</p><h2>{track === "external-classic" ? "Parcours classique" : "Parcours SPV"}</h2></div><span className="demoPill">Session active</span></div>
          {!issued && !loading && <div className="qcmEmpty"><p>{message || "Aucune question affichée."}</p><button className="primaryLink qcmAction" type="button" onClick={() => loadNextQuestion()} disabled={loading}>Chercher une autre question</button></div>}
          {issued && (
            <>
              <div className="qcmMeta"><span>Question · difficulté {issued.question.difficulty}/4</span><span>{issued.question.estimatedSeconds} sec. estimées</span></div>
              <h3 className="qcmQuestion">{issued.question.prompt}</h3>
              <div className="qcmOptions">
                {issued.question.options.map((option, index) => (
                  <button type="button" key={option.id} className={`qcmOption ${selected === option.id ? "selected" : ""} ${answer && option.id === answer.correction.correctOptionId ? "correct" : ""} ${answer && selected === option.id && !answer.correct ? "incorrect" : ""}`} onClick={() => !answer && setSelected(option.id)} disabled={Boolean(answer || loading)}>
                    <span>{String.fromCharCode(65 + index)}</span>{option.text}
                  </button>
                ))}
              </div>
              {!answer ? (
                <button className="primaryLink qcmAction" type="button" onClick={submitAnswer} disabled={!selected || loading}>{loading ? "Enregistrement…" : "Valider ma réponse"}</button>
              ) : (
                <div className={`qcmCorrection ${answer.correct ? "isCorrect" : "isIncorrect"}`} role="status">
                  <strong>{answer.correct ? "Bonne réponse !" : "Ce n’est pas la bonne réponse."}</strong>
                  <p>{answer.correction.explanation}</p>
                  <div className="qcmCorrectionActions">
                    <button className="reportOpenButton" type="button" onClick={() => setReportOpen(value => !value)}>⚑ Signaler un problème</button>
                    <button className="primaryLink qcmAction" type="button" onClick={() => loadNextQuestion()} disabled={loading}>Question suivante</button>
                  </div>
                </div>
              )}
              {reportOpen && answer && !reportSent && (
                <form className="reportForm" onSubmit={submitReport}>
                  <label htmlFor="live-report-category">Nature du problème</label>
                  <select id="live-report-category" value={reportCategory} onChange={event => setReportCategory(event.target.value as typeof reportCategory)}>
                    {reportCategories.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                  </select>
                  <label htmlFor="live-report-description">Décris le problème <span>(obligatoire)</span></label>
                  <textarea id="live-report-description" value={reportDescription} onChange={event => setReportDescription(event.target.value)} required maxLength={2000} rows={3}/>
                  <label htmlFor="live-report-suggestion">Ta proposition (facultatif)</label>
                  <textarea id="live-report-suggestion" value={suggestedAnswer} onChange={event => setSuggestedAnswer(event.target.value)} maxLength={1000} rows={2}/>
                  <p className="reportPrivacy">Ton signalement sera transmis à l’équipe pédagogique. Il ne modifie jamais automatiquement le corrigé officiel.</p>
                  <div className="reportActions"><button type="button" className="reportCancel" onClick={() => setReportOpen(false)}>Annuler</button><button type="submit" className="reportSubmit" disabled={loading || !reportDescription.trim()}>{loading ? "Envoi…" : "Envoyer"}</button></div>
                </form>
              )}
              {reportSent && <p className="reportSuccess" role="status">Signalement envoyé. Merci pour ton retour.</p>}
            </>
          )}
        </section>
      )}
      {message && <p className="qcmError" role="alert">{message}</p>}
      <p className="authFinePrint">Tes réponses sont enregistrées dans ta session. Le signalement est examiné par l’équipe pédagogique ; seul un éditeur habilité peut modifier une question.</p>
    </main>
  );
}
