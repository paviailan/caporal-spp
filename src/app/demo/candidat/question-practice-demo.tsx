"use client";

import { useMemo, useState, type FormEvent } from "react";
import { recordPracticeAnswer, summarizePracticeAttempts, type PracticeAttempt, type PublishedPracticeQuestion } from "../../../planning/practice-session";

const questions: PublishedPracticeQuestion[] = [
  {
    id: "DEMO-MATH-001", version: 1, track: "external-classic", status: "published",
    options: [{ id: "A", text: "0,7" }, { id: "B", text: "0,65" }, { id: "C", text: "0,69" }, { id: "D", text: "0,607" }],
    correctOptionId: "A",
    explanation: "On peut écrire 0,7 sous la forme 0,70. En comparant les centièmes, 70 centièmes est supérieur à 65, 69 et 60,7 centièmes."
  },
  {
    id: "DEMO-MATH-002", version: 1, track: "external-classic", status: "published",
    options: [{ id: "A", text: "3,008 ; 3,08 ; 3,18 ; 3,8" }, { id: "B", text: "3,8 ; 3,18 ; 3,08 ; 3,008" }, { id: "C", text: "3,008 ; 3,18 ; 3,08 ; 3,8" }, { id: "D", text: "3,08 ; 3,008 ; 3,8 ; 3,18" }],
    correctOptionId: "A",
    explanation: "En alignant les chiffres après la virgule, on obtient 3,008 ; 3,080 ; 3,180 ; 3,800. Cet ordre est bien croissant."
  },
  {
    id: "DEMO-MATH-003", version: 1, track: "external-classic", status: "published",
    options: [{ id: "A", text: "4 205,7" }, { id: "B", text: "4 205,07" }, { id: "C", text: "4 250,07" }, { id: "D", text: "4 205,007" }],
    correctOptionId: "B",
    explanation: "Sept centièmes correspondent à 0,07. En ajoutant cette partie à 4 205 unités, on obtient 4 205,07."
  }
];

const reportReasons = [
  ["incorrect-answer", "Réponse ou corrigé incorrect"],
  ["ambiguous-wording", "Énoncé ambigu"],
  ["multiple-valid-answers", "Plusieurs réponses possibles"],
  ["outdated-reference", "Référence obsolète"],
  ["incorrect-explanation", "Explication incorrecte"],
  ["calculation-error", "Erreur de calcul"],
  ["other", "Autre problème"]
] as const;

export function QuestionPracticeDemo() {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState("");
  const [attempts, setAttempts] = useState<PracticeAttempt[]>([]);
  const [currentAttempt, setCurrentAttempt] = useState<PracticeAttempt | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<(typeof reportReasons)[number][0]>("incorrect-answer");
  const [reportText, setReportText] = useState("");
  const [suggestedAnswer, setSuggestedAnswer] = useState("");
  const [reportSent, setReportSent] = useState(false);
  const question = questions[index];
  const summary = useMemo(() => summarizePracticeAttempts(attempts), [attempts]);
  const finished = index >= questions.length;

  function validateAnswer() {
    if (!question || !selected || currentAttempt) return;
    const attempt = recordPracticeAnswer(question, selected, new Date().toISOString(), `DEMO-ATTEMPT-${attempts.length + 1}`);
    setCurrentAttempt(attempt);
    setAttempts((previous) => [...previous, attempt]);
  }

  function nextQuestion() {
    setIndex((previous) => previous + 1);
    setSelected("");
    setCurrentAttempt(null);
    setReportOpen(false);
    setReportSent(false);
    setReportText("");
    setSuggestedAnswer("");
  }

  function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reportText.trim()) return;
    // Démo locale : le signalement n'est ni envoyé ni enregistré.
    setReportSent(true);
  }

  function restart() {
    setIndex(0);
    setSelected("");
    setAttempts([]);
    setCurrentAttempt(null);
    setReportOpen(false);
    setReportSent(false);
    setReportText("");
    setSuggestedAnswer("");
  }

  return (
    <section className="demoCard full practiceDemo">
      <div className="practiceHeading">
        <div><p className="eyebrow">PARCOURS CLASSIQUE · EXEMPLE</p><h2>Entraînement QCM</h2></div>
        <span className="demoPill">Simulation interactive</span>
      </div>
      {!finished ? (
        <>
          <div className="practiceMeta"><span>Question {index + 1} / {questions.length}</span><span>{summary.correct} bonne{summary.correct > 1 ? "s" : ""} réponse{summary.correct > 1 ? "s" : ""}</span></div>
          <div className="practiceProgress"><span style={{ width: `${(index / questions.length) * 100}%` }} /></div>
          <p className="practiceQuestion">{[
            "Quel nombre est le plus grand ?",
            "Quel classement présente ces nombres dans l'ordre croissant : 3,08 ; 3,8 ; 3,18 ; 3,008 ?",
            "Quelle écriture en chiffres correspond à « quatre mille deux cent cinq unités et sept centièmes » ?"
          ][index]}</p>
          <div className="practiceOptions">
            {question.options.map((option) => (
              <button key={option.id} type="button" className={`practiceOption ${selected === option.id ? "selected" : ""} ${currentAttempt && option.id === question.correctOptionId ? "correct" : ""} ${currentAttempt?.selectedOptionId === option.id && !currentAttempt.correct ? "incorrect" : ""}`} onClick={() => !currentAttempt && setSelected(option.id)} disabled={Boolean(currentAttempt)}>
                <span>{option.id}</span>{option.text}
              </button>
            ))}
          </div>
          {!currentAttempt ? (
            <button type="button" className="reportSubmit practiceValidate" disabled={!selected} onClick={validateAnswer}>Valider ma réponse</button>
          ) : (
            <div className={`practiceCorrection ${currentAttempt.correct ? "isCorrect" : "isIncorrect"}`} role="status">
              <strong>{currentAttempt.correct ? "Bonne réponse !" : "Ce n’est pas la bonne réponse."}</strong>
              <p>{question.explanation}</p>
              <div className="practiceCorrectionActions">
                <button type="button" className="reportOpenButton" onClick={() => setReportOpen((value) => !value)}>⚑ Signaler un problème</button>
                <button type="button" className="reportSubmit" onClick={nextQuestion}>{index === questions.length - 1 ? "Voir mon bilan" : "Question suivante"}</button>
              </div>
            </div>
          )}
          {reportOpen && currentAttempt && !reportSent && (
            <form className="reportForm" onSubmit={submitReport}>
              <label htmlFor="practice-report-reason">Nature du problème</label>
              <select id="practice-report-reason" value={reportReason} onChange={(event) => setReportReason(event.target.value as typeof reportReason)}>
                {reportReasons.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
              </select>
              <label htmlFor="practice-report-text">Explique le problème <span>(obligatoire)</span></label>
              <textarea id="practice-report-text" value={reportText} onChange={(event) => setReportText(event.target.value)} maxLength={2000} required rows={3} placeholder="Décris ce qui te semble incorrect…"/>
              <label htmlFor="practice-suggested-answer">Ta proposition (facultatif)</label>
              <textarea id="practice-suggested-answer" value={suggestedAnswer} onChange={(event) => setSuggestedAnswer(event.target.value)} maxLength={1000} rows={2} placeholder="Quelle réponse te paraît juste ?"/>
              <p className="reportPrivacy">Simulation uniquement. Ta proposition ne peut jamais modifier le corrigé officiel.</p>
              <div className="reportActions"><button type="button" className="reportCancel" onClick={() => setReportOpen(false)}>Annuler</button><button type="submit" className="reportSubmit" disabled={!reportText.trim()}>Envoyer le signalement</button></div>
            </form>
          )}
          {reportSent && <p className="reportSuccess" role="status">Signalement simulé. Dans la vraie application, il sera transmis à l’équipe pédagogique sans changer le corrigé.</p>}
        </>
      ) : (
        <div className="practiceSummary">
          <p className="eyebrow">FIN DE LA SÉANCE</p><h3>{summary.correct} / {summary.total} bonnes réponses</h3>
          <div className="practiceScore">{summary.accuracyPercent}<span>%</span></div>
          <p>Ce résultat est un indicateur sur cette courte série. Il ne suffit pas à lui seul pour déclarer une compétence maîtrisée.</p>
          <button type="button" className="reportSubmit" onClick={restart}>Recommencer la série</button>
        </div>
      )}
      <p className="reportPrivacy">Questions de démonstration fictives. Les réponses et le score restent en mémoire temporaire de cette page ; aucun historique n’est enregistré.</p>
    </section>
  );
}
