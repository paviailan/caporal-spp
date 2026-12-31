"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { getTrackPedagogicalCatalog } from "@/planning/catalog";
import {INITIAL_BANK_NOTICE} from "@/planning/content-beta";
import { ContentSources } from "../components/content-sources";
import type {ContentSource} from "@/planning/content-source";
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
  correction: { correctOptionId: string; explanation: string; sources?:ContentSource[] };
};
type SessionSummary = {
  id: string; track: Track; status: "active" | "completed" | "abandoned";
  startedAt: string; completedAt?: string; totalAttempts: number;
  correctAttempts: number; accuracyPercent: number; lastActivityAt?: string;
};
type CandidateReport = {
  id: string; questionId: string; questionVersion: number; promptSnapshot: string;
  category: string; description: string; status: "open" | "in-review" | "resolved";
  decision?: string; submittedAt: string;
};
type CandidateProgress = {
  totalAttempts: number; correctAttempts: number; accuracyPercent: number;
  trend: string;
  objectiveAssessments: {
    objectiveId: string; chapterId: string; title: string;
    status: "not-evaluated" | "needs-work" | "developing" | "consolidated";
    confidence: "low" | "medium" | "high"; validAttemptCount: number;
    distinctQuestionCount: number; accuracyPercent: number; lastPracticedOn: string | null;
  }[];
  chapterAssessments: {
    chapterId: string; status: string; masteryPercent: number;
    accuracyPercent: number; priorityScore: number; nextReviewOn: string;
    isDue: boolean; explanation: string;
  }[];
  history: { id: string; date: string; correct: boolean; chapterId: string; difficulty: number }[];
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
  const [chapterFilter, setChapterFilter] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState("");
  const catalog = getTrackPedagogicalCatalog(track);
  const knownChapters = catalog.domains.flatMap(domain => domain.chapters);
  const validChapterFilter = knownChapters.some(chapter => chapter.id === chapterFilter) ? chapterFilter : "";
  const [preparationLoaded, setPreparationLoaded] = useState(false);
  const [preparationError, setPreparationError] = useState("");
  const preparationTrackLoaded = useRef(false);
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
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [progress, setProgress] = useState<CandidateProgress | null>(null);
  const [candidateReports, setCandidateReports] = useState<CandidateReport[]>([]);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState("");

  async function refreshOverview() {
    setOverviewLoading(true);
    setOverviewError("");
    try {
      const [sessionRows, progressData, reportRows] = await Promise.all([
        requestJson<SessionSummary[]>(`/api/practice-sessions?track=${track}`, { method: "GET" }),
        requestJson<CandidateProgress>(`/api/candidate/progress?track=${track}`, { method: "GET" }),
        requestJson<CandidateReport[]>("/api/candidate/question-reports", { method: "GET" })
      ]);
      setSessions(sessionRows);
      setProgress(progressData);
      setCandidateReports(reportRows);
    } catch (caught) {
      setOverviewError(caught instanceof Error ? caught.message : "Impossible de charger ton bilan.");
    } finally {
      setOverviewLoading(false);
    }
  }

  useEffect(() => {
    if (!session || !preparationLoaded) return;
    let cancelled = false;
    async function load() {
      try {
        const [sessionRows, progressData, reportRows] = await Promise.all([
          requestJson<SessionSummary[]>(`/api/practice-sessions?track=${track}`, { method: "GET" }),
          requestJson<CandidateProgress>(`/api/candidate/progress?track=${track}`, { method: "GET" }),
          requestJson<CandidateReport[]>("/api/candidate/question-reports", { method: "GET" })
        ]);
        if (!cancelled) {
          setSessions(sessionRows);
          setProgress(progressData);
          setCandidateReports(reportRows);
          setOverviewError("");
        }
      } catch (caught) {
        if (!cancelled) setOverviewError(caught instanceof Error ? caught.message : "Impossible de charger ton bilan.");
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [session, track, preparationLoaded]);


  useEffect(() => {
    if (!session) {
      preparationTrackLoaded.current = false;
      setPreparationLoaded(false);
      setPreparationError("");
      return;
    }
    if (preparationTrackLoaded.current) return;
    preparationTrackLoaded.current = true;
    let active = true;
    fetch("/api/candidate/onboarding", { credentials: "same-origin" })
      .then(async response => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error?.message || "Impossible de charger ta préparation.");
        if (!active) return;
        const preparationTrack = payload?.data?.activePreparation?.track;
        if (preparationTrack !== "external-classic" && preparationTrack !== "external-spv") {
          throw new Error("Configure une préparation active avant de commencer tes séances QCM.");
        }
        setTrack(preparationTrack);
        const requestedChapter = new URLSearchParams(window.location.search).get("chapter");
        if (requestedChapter && getTrackPedagogicalCatalog(preparationTrack).domains.some(domain => domain.chapters.some(chapter => chapter.id === requestedChapter))) setChapterFilter(requestedChapter);
      })
      .catch(caught => {
        if (active) setPreparationError(caught instanceof Error ? caught.message : "Impossible de charger ta préparation.");
      })
      .finally(() => { if (active) setPreparationLoaded(true); });
    return () => { active = false; };
  }, [session]);

  async function closeCurrentSession(action: "complete" | "abandon") {
    if (!sessionId || loading) return;
    setLoading(true); setMessage("");
    try {
      await requestJson(`/api/practice-sessions/${encodeURIComponent(sessionId)}/${action}`, { method: "POST" });
      setSessionId(""); setIssued(null); setSelected(""); setAnswer(null);
      setReportOpen(false); setReportSent(false);
      await refreshOverview();
      setMessage(action === "complete" ? "Séance terminée et enregistrée." : "Séance abandonnée.");
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Impossible de clôturer la séance.");
    } finally { setLoading(false); }
  }

  async function resumeSession(item: SessionSummary) {
    if (item.status !== "active" || loading) return;
    setTrack(item.track);
    setSessionId(item.id);
    setIssued(null); setSelected(""); setAnswer(null); setMessage("");
    await loadNextQuestion(item.id);
  }

  async function startSession() {
    setLoading(true); setMessage("");
    try {
      const result = await requestJson<{ id: string }>("/api/practice-sessions", {
        method: "POST", body: JSON.stringify({ track })
      });
      setSessionId(result.id);
      setIssued(null); setSelected(""); setAnswer(null);
      await loadNextQuestion(result.id);
      await refreshOverview();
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
        { method: "POST", body: JSON.stringify({ ...(validChapterFilter ? { chapterId: validChapterFilter } : {}), ...(difficultyFilter ? { difficulty: Number(difficultyFilter) } : {}) }) }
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
      void refreshOverview();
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
      await refreshOverview();
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Impossible d'envoyer le signalement.");
    } finally { setLoading(false); }
  }

  async function signOut() {
    await authClient.signOut();
    setSessionId(""); setIssued(null); setAnswer(null); setSessions([]); setProgress(null); setCandidateReports([]);
  }

  if (isPending) return <main className="authShell"><p>Vérification de ta session…</p></main>;
  if (!session) return (
    <main className="authShell">
      <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><Link className="backLink" href="/">← Accueil</Link></header>
      <section className="authPanel">
        <p className="eyebrow">ENTRAÎNEMENT QCM</p><h1>Connecte-toi pour commencer.</h1>
        <p className="authIntro">{sessionError ? "La session n'a pas pu être vérifiée." : "Tes séances et tes réponses seront associées à ton compte candidat."}</p>
        <div className="heroActions">
          <Link className="primaryLink authSubmit" href="/inscription">Créer mon compte</Link>
          <Link className="secondaryLink" href="/connexion">J’ai déjà un compte</Link>
        </div>
      </section>
    </main>
  );

  function renderFilters() {
    return <div className="qcmFilters">
      <label>Chapitre
        <select value={validChapterFilter} onChange={event => setChapterFilter(event.target.value)} disabled={loading}>
          <option value="">Tous les chapitres</option>
          {catalog.domains.map(domain => <optgroup key={domain.id} label={domain.officialLabel}>{domain.chapters.map(chapter => <option key={chapter.id} value={chapter.id}>{chapter.title}</option>)}</optgroup>)}
        </select>
      </label>
      <label>Difficulté
        <select value={difficultyFilter} onChange={event => setDifficultyFilter(event.target.value)} disabled={loading}>
          <option value="">Tous les niveaux</option>{[1,2,3,4].map(level => <option key={level} value={level}>{level}/4</option>)}
        </select>
      </label>
      <small>Les filtres s’appliquent aux nouvelles questions. Une question déjà réservée sera reprise en priorité.</small>
    </div>;
  }

  return (
    <main className="qcmShell">
      <header className="authTop">
        <Link className="brand" href="/">CAPORAL<span>SPP</span></Link>
        <div className="qcmUser"><span>{session.user.name || session.user.email}</span><button type="button" onClick={signOut}>Déconnexion</button></div>
      </header>
      <section className="qcmIntro">
        <p className="eyebrow">ESPACE CANDIDAT · ENTRAÎNEMENT</p>
        <h1>À toi de jouer.</h1>
        <p>{INITIAL_BANK_NOTICE}</p><p><Link href="/candidat/contenus-provisoires" className="primaryLink">QCM provisoires (bêta)</Link></p>
        <p>Les questions sont sélectionnées dans la banque publiée correspondant à ton parcours. Le corrigé reste caché jusqu'à la validation de ta réponse.</p>
        <p><Link className="secondaryLink" href="/candidat">Mon tableau de bord</Link></p>
        <p><Link className="secondaryLink" href="/candidat/diagnostic">Faire ou consulter mon auto-positionnement initial</Link></p>
        <p><Link className="secondaryLink" href="/candidat/programme">Consulter ou construire mon programme</Link></p>
        <p><Link className="secondaryLink" href="/candidat/diagnostic/assessment">Faire ou reprendre le diagnostic de connaissances</Link></p>
        <p><Link className="secondaryLink" href="/candidat/diagnostic/readiness">Vérifier la couverture du diagnostic QCM objectif</Link></p>
      </section>
      {!sessionId ? (
        <section className="qcmCard">
          <h2>Démarrer une séance</h2>
          {preparationError ? <p className="qcmError" role="alert">{preparationError} <Link href="/candidat/onboarding">Configurer ma préparation</Link></p> : (
            <>
              <p className="qcmTrackSummary">
                Ton parcours actif : <strong>{track === "external-classic" ? "Concours externe classique" : "Concours externe réservé aux SPV"}</strong>
              </p>
              <p className="onboardingHint">Le parcours utilisé pour les séances correspond à ta préparation active. Pour changer de voie, modifie d'abord ta préparation.</p>
            </>
          )}
          {preparationLoaded && !preparationError && renderFilters()}
          <button className="primaryLink qcmAction" type="button" onClick={startSession} disabled={loading || !preparationLoaded || Boolean(preparationError)}>{!preparationLoaded ? "Chargement de ta préparation…" : loading ? "Préparation…" : "Commencer"}</button>
        </section>
      ) : (
        <section className="qcmCard">
          <div className="qcmSessionHead">
            <div><p className="eyebrow">SESSION EN COURS</p><h2>{track === "external-classic" ? "Parcours classique" : "Parcours SPV"}</h2></div>
            <div className="qcmSessionControls"><span className="demoPill">Session active</span><button type="button" onClick={() => closeCurrentSession("abandon")} disabled={loading}>Abandonner</button></div>
          </div>
          {renderFilters()}
          {!issued && !loading && <div className="qcmEmpty"><p>{message || "Aucune question affichée."}</p><div className="qcmCorrectionActions"><button className="secondaryLink" type="button" onClick={() => closeCurrentSession("complete")} disabled={loading}>Terminer la séance</button><button className="primaryLink qcmAction" type="button" onClick={() => loadNextQuestion()} disabled={loading}>Chercher une autre question</button></div></div>}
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
                <div className="qcmCorrectionActions"><button className="reportOpenButton" type="button" onClick={() => setReportOpen(value => !value)}>⚑ Signaler un problème</button><button className="primaryLink qcmAction" type="button" onClick={submitAnswer} disabled={!selected || loading}>{loading ? "Enregistrement…" : "Valider ma réponse"}</button></div>
              ) : (
                <div className={`qcmCorrection ${answer.correct ? "isCorrect" : "isIncorrect"}`} role="status">
                  <strong>{answer.correct ? "Bonne réponse !" : "Ce n’est pas la bonne réponse."}</strong>
                  <p>{answer.correction.explanation}</p>
                  <ContentSources sources={answer.correction.sources}/>
                  <div className="qcmCorrectionActions">
                    <button className="reportOpenButton" type="button" onClick={() => setReportOpen(value => !value)}>⚑ Signaler un problème</button>
                    <button className="primaryLink qcmAction" type="button" onClick={() => loadNextQuestion()} disabled={loading}>Question suivante</button>
                  </div>
                </div>
              )}
              {reportOpen && !reportSent && (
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
      <section className="qcmOverview">
        <div className="qcmOverviewHeader"><div><p className="eyebrow">TON SUIVI</p><h2>Progression et historique</h2></div><span className="demoPill">{overviewLoading ? "Actualisation…" : "Données enregistrées"}</span></div>
        {overviewError && <p className="qcmError" role="alert">{overviewError}</p>}
        {progress && (
          <>
            <div className="qcmKpis">
              <div><span>Réponses validées</span><strong>{progress.totalAttempts}</strong></div>
              <div><span>Bonnes réponses</span><strong>{progress.correctAttempts}</strong></div>
              <div><span>Réussite globale</span><strong>{progress.accuracyPercent}%</strong></div>
              <div><span>Tendance</span><strong>{progress.trend === "insufficient-data" ? "Données insuffisantes" : progress.trend === "improving" ? "En hausse" : progress.trend === "declining" ? "En baisse" : "Stable"}</strong></div>
            </div>
            <div className="qcmOverviewGrid">
              <div className="qcmOverviewPanel">
                <h3>Chapitres à travailler en priorité</h3>
                {progress.chapterAssessments.slice(0, 5).map(item => (
                  <div className="qcmChapterRow" key={item.chapterId}>
                    <div><strong>{knownChapters.find(chapter => chapter.id === item.chapterId)?.title ?? item.chapterId}</strong><span>{item.status === "not-evaluated" ? "À découvrir" : item.status === "mastered" ? "Maîtrisé" : item.status === "to-review" ? "À réviser" : item.status === "fragile" ? "Fragile" : "En progression"}</span></div>
                    <b>{item.masteryPercent}%</b>
                  </div>
                ))}
              </div>
              <div className="qcmOverviewPanel">
                <h3>Dernières séances</h3>
                {sessions.length === 0 && <p className="qcmEmptyText">Aucune séance enregistrée pour ce parcours.</p>}
                {sessions.slice(0, 5).map(item => (
                  <div className="qcmSessionRow" key={item.id}>
                    <div><strong>{new Date(item.startedAt).toLocaleDateString("fr-FR")}</strong><span>{item.status === "active" ? "En cours" : item.status === "completed" ? "Terminée" : "Abandonnée"} · {item.totalAttempts} réponse(s)</span></div>
                    <b>{item.accuracyPercent}%</b>
                    {item.status === "active" && !sessionId && (
                      <button className="qcmResumeButton" type="button" onClick={() => void resumeSession(item)} disabled={loading}>Reprendre</button>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div className="qcmOverviewPanel" style={{marginTop:16}}>
              <h3>Objectifs d’apprentissage</h3>
              <p className="qcmEmptyText">Indicateurs calculés à partir de tes réponses enregistrées. Un objectif n’est considéré comme consolidé qu’avec plusieurs questions et plusieurs séances ; ces indicateurs restent des repères de travail, pas une validation officielle.</p>
              {progress.objectiveAssessments.length === 0
                ? <p className="qcmEmptyText">Aucun objectif détaillé n’est encore disponible pour ce parcours.</p>
                : progress.objectiveAssessments.slice(0, 8).map(item => (
                  <div className="qcmChapterRow" key={item.objectiveId}>
                    <div><strong>{item.title}</strong><span>{item.status === "not-evaluated" ? "Non évalué" : item.status === "needs-work" ? "À renforcer" : item.status === "consolidated" ? "Consolidé" : "En progression"} · {item.validAttemptCount} réponse(s) · {item.distinctQuestionCount} question(s) distincte(s) · confiance {item.confidence === "low" ? "faible" : item.confidence === "medium" ? "moyenne" : "élevée"}{item.lastPracticedOn ? ` · vu le ${new Date(item.lastPracticedOn + "T12:00:00").toLocaleDateString("fr-FR")}` : ""}</span></div>
                    <b>{item.validAttemptCount ? `${item.accuracyPercent}%` : "—"}</b>
                  </div>
                ))}
            </div>
          </>
        )}
      </section>
      <section className="qcmOverviewPanel" style={{marginTop:16}}>
        <h3>Mes signalements</h3>
        {candidateReports.length === 0
          ? <p className="qcmEmptyText">Tu n’as pas encore envoyé de signalement.</p>
          : candidateReports.slice(0, 10).map(report => (
            <div className="qcmSessionRow" key={report.id}>
              <div>
                <strong>{new Date(report.submittedAt).toLocaleDateString("fr-FR")} · version {report.questionVersion}</strong>
                <span>{report.category.replaceAll("-", " ")} · {report.status === "open" ? "À examiner" : report.status === "in-review" ? "En cours d’examen" : "Traité"}{report.decision ? " · " + report.decision.replaceAll("-", " ") : ""}</span>
                <small>{report.promptSnapshot}</small>
                <small>{report.description}</small>
              </div>
            </div>
          ))}
      </section>
      <p className="authFinePrint">Tes réponses sont enregistrées dans ta session. Le signalement est examiné par l’équipe pédagogique ; seul un éditeur habilité peut modifier une question.</p>
    </main>
  );
}
