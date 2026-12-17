"use client";
import { useCallback, useEffect, useMemo, useState } from "react";

type Option = { id: string; text: string };
type Question = {
  questionId: string; questionVersion: number; chapterId: string; objectiveId: string;
  difficulty: 1 | 2 | 3 | 4; prompt: string; options: Option[];
};
type Answer = { questionId: string; selectedOptionId: string };
type Result = {
  track: string; totalQuestions: number; answeredQuestions: number; correctAnswers: number;
  accuracyPercent: number;
  objectives: { objectiveId: string; chapterId: string; questionCount: number; answeredCount: number; correctCount: number; accuracyPercent: number; evidence: "insufficient" | "initial" }[];
  notice: string;
};
type Session = {
  id: string; track: string; status: "active" | "completed" | "abandoned";
  questions: Question[]; answers: Answer[]; result?: Result; startedAt: string; completedAt?: string;
};
async function readJson(response: Response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error?.message || "Une erreur est survenue.");
  return payload.data;
}
export function CandidateDiagnosticRunner({ track, enabled }: { track: "external-classic" | "external-spv"; enabled: boolean }) {
  const [session, setSession] = useState<Session | null>(null);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [initialized, setInitialized] = useState(false);
  const answers = useMemo(() => new Map((session?.answers ?? []).map(answer => [answer.questionId, answer.selectedOptionId])), [session]);
  const currentQuestion = session?.questions[index];
  const selected = currentQuestion ? answers.get(currentQuestion.questionId) : undefined;
  const loadActive = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const data = await readJson(await fetch("/api/candidate/diagnostic", { credentials: "same-origin", cache: "no-store" }));
      setSession(data as Session | null);
      setIndex(0);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible de charger le diagnostic."); }
    finally { setLoading(false); setInitialized(true); }
  }, []);
  useEffect(() => { if (enabled) void loadActive(); }, [enabled, loadActive]);
  async function start() {
    setBusy(true); setError("");
    try {
      const data = await readJson(await fetch("/api/candidate/diagnostic", {
        method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
        body: JSON.stringify({ track })
      }));
      setSession(data as Session); setIndex(0);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible de démarrer le diagnostic."); }
    finally { setBusy(false); }
  }
  async function answer(selectedOptionId: string) {
    if (!session || !currentQuestion || answers.has(currentQuestion.questionId)) return;
    setBusy(true); setError("");
    try {
      await readJson(await fetch(`/api/candidate/diagnostic/${session.id}/answers`, {
        method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
        body: JSON.stringify({ questionId: currentQuestion.questionId, selectedOptionId })
      }));
      setSession(previous => previous ? {
        ...previous, answers: [...previous.answers, { questionId: currentQuestion.questionId, selectedOptionId }]
      } : previous);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer la réponse."); }
    finally { setBusy(false); }
  }
  async function complete() {
    if (!session || session.answers.length !== session.questions.length) return;
    setBusy(true); setError("");
    try {
      const result = await readJson(await fetch(`/api/candidate/diagnostic/${session.id}/complete`, {
        method: "POST", credentials: "same-origin"
      }));
      setSession(previous => previous ? { ...previous, status: "completed", result } : previous);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible de terminer le diagnostic."); }
    finally { setBusy(false); }
  }
  async function abandon() {
    if (!session) return;
    setBusy(true); setError("");
    try {
      await readJson(await fetch(`/api/candidate/diagnostic/${session.id}/abandon`, {
        method: "POST", credentials: "same-origin"
      }));
      setSession(null); setInitialized(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible d'abandonner le diagnostic."); }
    finally { setBusy(false); }
  }
  if (!enabled) return null;
  return (
    <section className="diagnosticDomain" aria-labelledby="diagnosticRunnerTitle">
      <div className="diagnosticDomainHeader"><h2 id="diagnosticRunnerTitle">Ton évaluation initiale</h2><span>{session ? `${session.answers.length}/${session.questions.length}` : "Prêt"}</span></div>
      {!initialized ? <p className="onboardingHint" role="status">{loading ? "Recherche d’un diagnostic en cours…" : "Chargement du diagnostic…"}</p> : null}
      {error ? <p role="alert" className="authError">{error}</p> : null}
      {initialized && !session ? (
        <div>
          <p className="authIntro">Le questionnaire est distinct des entraînements QCM. Tes réponses servent uniquement à établir ton niveau de départ.</p>
          <button type="button" className="primaryButton" disabled={busy} onClick={() => void start()}>{busy ? "Préparation…" : "Commencer mon diagnostic"}</button>
        </div>
      ) : null}
      {session?.status === "active" && currentQuestion ? (
        <div>
          <p className="onboardingHint">Question {index + 1} sur {session.questions.length} · {currentQuestion.chapterId}</p>
          <h3>{currentQuestion.prompt}</h3>
          <div className="diagnosticAnswerList">
            {currentQuestion.options.map((option, optionIndex) => (
              <button key={option.id} type="button" className={selected === option.id ? "diagnosticAnswerSelected" : "diagnosticAnswer"} disabled={busy || Boolean(selected)} onClick={() => void answer(option.id)}>
                <span>{String.fromCharCode(65 + optionIndex)}.</span> {option.text}
                {selected === option.id ? " · Réponse enregistrée" : ""}
              </button>
            ))}
          </div>
          <div className="diagnosticRunnerActions">
            <button type="button" disabled={index === 0 || busy} onClick={() => setIndex(value => value - 1)}>Précédente</button>
            {index < session.questions.length - 1
              ? <button type="button" disabled={!selected || busy} onClick={() => setIndex(value => value + 1)}>Question suivante</button>
              : <button type="button" disabled={session.answers.length !== session.questions.length || busy} onClick={() => void complete()}>{busy ? "Finalisation…" : "Terminer le diagnostic"}</button>}
            <button type="button" disabled={busy} onClick={() => void abandon()}>Abandonner</button>
          </div>
          <p className="onboardingHint">Chaque réponse est enregistrée automatiquement. Tu peux quitter puis reprendre plus tard.</p>
        </div>
      ) : null}
      {session?.status === "completed" && session.result ? (
        <div>
          <div className="diagnosticSummary">
            <strong>{session.result.accuracyPercent}%</strong>
            <span>de bonnes réponses · {session.result.correctAnswers}/{session.result.answeredQuestions} réponses correctes</span>
            <small>{session.result.answeredQuestions}/{session.result.totalQuestions} questions traitées</small>
          </div>
          <h3>Résultats par objectif</h3>
          <ul>{session.result.objectives.map(objective => (
            <li key={objective.objectiveId}>
              <span>{objective.objectiveId}</span>
              <small>{objective.correctCount}/{objective.answeredCount} · {objective.evidence === "initial" ? "Première indication" : "Données insuffisantes"}</small>
            </li>
          ))}</ul>
          <p className="onboardingHint">{session.result.notice}</p>
          <a className="primaryButton" href="/candidat/programme">Construire mon programme personnalisé</a>
        </div>
      ) : null}
    </section>
  );
}
