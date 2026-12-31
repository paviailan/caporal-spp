import {ContentReportButton} from "../components/content-report-button";
import { ContentSources } from "../components/content-sources";
import type { TimedPracticeResult } from "@/planning/candidate-timed-practice";

export function TimedPracticeCorrection({result}: {result:TimedPracticeResult}) {
  return <>
    <div className="diagnosticReadinessSummary"><strong>{result.scoredQuestions?result.accuracyPercent+"%":"—"}</strong>
      <span>{result.correctAnswers}/{result.scoredQuestions} bonnes réponses · {result.unansweredQuestions} sans réponse</span>
      <small>{result.status==="expired"?"Temps écoulé":"Série remise"} · score pédagogique, pas une note de concours.</small>
      {result.invalidatedQuestions>0 && <small>{result.invalidatedQuestions} question(s) neutralisée(s), hors score.</small>}
    </div>
    <h3>Correction</h3>
    <ul className="weeklySuggestions">{result.answers.map(q=><li key={q.questionId}>
      <strong style={{whiteSpace:"pre-wrap"}}>{q.prompt}</strong>
      <p>{q.status==="correct"?"Correct":q.status==="incorrect"?"Incorrect":q.status==="invalidated"?"Neutralisée":"Sans réponse"}</p>
      <p>Ton choix : {q.options.find(o=>o.id===q.selectedOptionId)?.text ?? "Aucun"}</p>
      {q.correctOptionId && <p>Réponse attendue : {q.options.find(o=>o.id===q.correctOptionId)?.text}</p>}<p>{q.explanation}</p><ContentSources sources={q.sources}/><ContentReportButton key={result.sessionId+":"+q.questionId} target={{kind:"timed-question",sessionId:result.sessionId,questionId:q.questionId}}/>
    </li>)}</ul>
  </>;
}
