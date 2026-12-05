import { createMockExamSession, recordMockExamAnswer, submitMockExam } from "../../../planning/mock-exam-session";
import { gradeMockExamSession, type PrivateMockExamQuestionVersion } from "../../../planning/mock-exam-grading";
import { getOfficialMockExamPolicyRecord } from "../../../planning/official-exam-policy";
import { buildCandidateLearningSnapshot } from "../../../planning/learning-evidence";
import type { CandidatePracticeQuestion } from "../../../planning/question-selection";

function makeQuestion(id: string, part: "text" | "math", chapterId: string): CandidatePracticeQuestion {
  return {
    id,
    version: 1,
    track: "external-classic",
    domainId: part === "text" ? "text-document" : "mathematics",
    chapterId,
    learningObjectiveId: `${chapterId}-OBJ-01`,
    prompt: part === "text"
      ? "Exemple fictif : quelle information faut-il repérer en priorité dans un document ?"
      : "Exemple fictif : combien font 18 + 7 ?",
    options: [
      { id: "A", text: part === "text" ? "Un détail sans lien avec la question" : "24" },
      { id: "B", text: part === "text" ? "L'information qui répond précisément à la consigne" : "25" },
      { id: "C", text: part === "text" ? "La première phrase uniquement" : "26" },
      { id: "D", text: part === "text" ? "Le nombre de paragraphes" : "27" }
    ],
    difficulty: 2,
    estimatedSeconds: 45
  };
}

function makePrivateVersion(question: CandidatePracticeQuestion): PrivateMockExamQuestionVersion {
  return {
    ...question,
    status: "published",
    correctOptionId: "B",
    explanation: question.domainId === "text-document"
      ? "Il faut sélectionner l'information directement utile pour répondre à la consigne, puis vérifier son contexte."
      : "18 + 7 = 25. On peut décomposer 7 en 2 + 5 : 18 + 2 = 20, puis 20 + 5 = 25."
  };
}

function createDemoResult() {
  const policy = getOfficialMockExamPolicyRecord("external-classic");
  const [textPart, mathPart] = policy.parts;
  const questions = [
    makeQuestion("DEMO-TEXT-01", "text", "READ-01"),
    makeQuestion("DEMO-TEXT-02", "text", "READ-02"),
    makeQuestion("DEMO-MATH-01", "math", "MATH-01"),
    makeQuestion("DEMO-MATH-02", "math", "MATH-02"),
    makeQuestion("DEMO-MATH-03", "math", "MATH-03")
  ];
  const privateVersions = questions.map(makePrivateVersion);
  let session = createMockExamSession({
    id: "demo-mock-exam-result",
    startedAt: "2026-12-05T08:00:00.000Z",
    policy,
    questionsByPart: {
      [textPart.id]: questions.slice(0, 2),
      [mathPart.id]: questions.slice(2)
    }
  });

  const responses: Array<[string, string, string]> = [
    ["DEMO-TEXT-01", "B", "2026-12-05T08:10:00.000Z"],
    ["DEMO-TEXT-02", "A", "2026-12-05T08:20:00.000Z"],
    ["DEMO-MATH-01", "B", "2026-12-05T09:10:00.000Z"],
    ["DEMO-MATH-02", "C", "2026-12-05T09:20:00.000Z"]
  ];
  for (const [questionId, selectedOptionId, answeredAt] of responses) {
    session = recordMockExamAnswer(session, { questionId, selectedOptionId, answeredAt });
  }
  session = submitMockExam(session, "2026-12-05T09:50:00.000Z");
  const result = gradeMockExamSession({ session, privateQuestionVersions: privateVersions });
  const snapshot = buildCandidateLearningSnapshot({
    track: "external-classic",
    existingAttempts: [],
    examResult: result,
    chapters: [
      { chapterId: "READ-01", importance: 3 },
      { chapterId: "READ-02", importance: 3 },
      { chapterId: "MATH-01", importance: 4 },
      { chapterId: "MATH-02", importance: 4 },
      { chapterId: "MATH-03", importance: 4 }
    ],
    today: "2026-12-05"
  });
  return { result, progress: snapshot.progress, insertedCount: snapshot.insertedAttemptIds.length };
}

const demo = createDemoResult();
const statusLabels = {
  correct: "Bonne réponse",
  incorrect: "À retravailler",
  unanswered: "Sans réponse",
  invalidated: "Question neutralisée"
};

export function MockExamResultDemo() {
  const { result, progress, insertedCount } = demo;
  return (
    <section className="demoCard full mockResultDemo">
      <div className="mockResultHeader">
        <div>
          <p className="eyebrow">RAPPORT D'EXAMEN BLANC · EXEMPLE FICTIF</p>
          <h2>Ton bilan après l'épreuve</h2>
          <p className="demoMuted">La correction apparaît uniquement après la remise de la copie.</p>
        </div>
        <span className="mockResultStatus">Épreuve terminée</span>
      </div>

      <div className="mockResultKpis">
        <div><span>Résultat</span><strong>{result.accuracyPercent}%</strong></div>
        <div><span>Bonnes réponses</span><strong>{result.correctAnswers}/{result.scoredQuestions}</strong></div>
        <div><span>Réponses données</span><strong>{result.answeredQuestions}/{result.totalQuestions}</strong></div>
        <div><span>Sans réponse</span><strong>{result.unansweredQuestions}</strong></div>
      </div>

      <div className="mockResultSection">
        <h3>Résultats par épreuve</h3>
        <div className="mockResultBreakdowns">
          {result.parts.map(part => (
            <div className="mockResultBreakdown" key={part.id}>
              <div><strong>{part.title}</strong><b>{part.accuracyPercent}%</b></div>
              <div className="mockResultTrack"><span style={{ width: `${part.accuracyPercent}%` }} /></div>
              <small>{part.correct} bonne(s) réponse(s) sur {part.total} question(s) comptabilisées · {part.unanswered} sans réponse</small>
            </div>
          ))}
        </div>
      </div>

      <div className="mockResultSection">
        <h3>Correction détaillée</h3>
        {result.answers.map((answer, index) => (
          <article className="mockAnswerReview" key={answer.questionId}>
            <div className="mockAnswerTop">
              <strong>Question {index + 1}</strong>
              <span className={`mockAnswerStatus ${answer.status}`}>{statusLabels[answer.status]}</span>
            </div>
            <p>{answer.prompt}</p>
            <div className="mockAnswerMeta">
              <span>Ta réponse : <b>{answer.selectedOptionId ?? "Aucune"}</b></span>
              <span>Réponse attendue : <b>{answer.correctOptionId ?? "Non applicable"}</b></span>
            </div>
            <p className="mockAnswerExplanation">{answer.explanation}</p>
          </article>
        ))}
      </div>

      <div className="mockResultLearning">
        <div>
          <p className="eyebrow">SUIVI PÉDAGOGIQUE</p>
          <h3>Cette épreuve alimente ta progression</h3>
          <p>{insertedCount} réponse(s) valide(s) intégrée(s) au suivi. Une relance du même enregistrement ne crée pas de doublon. Les questions sans réponse ne sont pas transformées en erreurs de connaissance et les questions neutralisées ne comptent pas.</p>
        </div>
        <div className="mockLearningStats">
          <strong>{progress.accuracyPercent}%</strong>
          <span>de réussite sur les réponses exploitables</span>
        </div>
      </div>
      <p className="progressFootnote">Démonstration avec données synthétiques. Le rapport réel sera calculé côté serveur et accessible uniquement après validation de l'épreuve.</p>
    </section>
  );
}
