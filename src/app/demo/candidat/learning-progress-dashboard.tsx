import type { LearningProgress } from "../../../planning/learning-progress";
import type { MasteryStatus, LearningErrorCategory } from "../../../planning/assessment";

const chapterNames: Record<string, string> = {
  "MATH-01": "Nombres et calculs", "MATH-02": "Fractions", "MATH-03": "Proportionnalité"
};
const statusLabels: Record<MasteryStatus, string> = {
  "not-evaluated": "Non évalué", "to-discover": "À découvrir", "in-progress": "En cours",
  fragile: "Fragile", mastered: "Maîtrisé", "to-review": "À réviser"
};
const errorLabels: Record<LearningErrorCategory, string> = {
  "knowledge-gap": "Lacune de connaissance", confusion: "Confusion",
  calculation: "Erreur de calcul", misreading: "Mauvaise lecture", reasoning: "Raisonnement", rushed: "Précipitation"
};
const dateLabel = (value: string) => new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit", month: "short"
}).format(new Date(value + "T12:00:00"));

export function LearningProgressDashboard({ progress }: { progress: LearningProgress }) {
  const chapters = progress.chapterAssessments;
  const recurringErrors = Object.entries(progress.errorCounts).filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1]);
  const due = chapters.filter(chapter => chapter.isDue && chapter.status !== "not-evaluated");
  const recent = [...progress.history].reverse().slice(0, 8);
  const trendLabel = { improving: "En progression", stable: "Stable", declining: "En baisse", "insufficient-data": "Pas assez de recul" }[progress.trend];
  return (
    <section className="demoCard full learningDashboard">
      <div className="practiceHeading"><div><p className="eyebrow">ESPACE CANDIDAT · EXEMPLE FICTIF</p><h2>Ma progression</h2></div><span className="demoPill">Parcours {progress.track === "external-classic" ? "classique" : "SPV"}</span></div>
      <div className="progressKpis">
        <div><span>Réponses valides</span><strong>{progress.totalAttempts}</strong></div>
        <div><span>Réussite globale</span><strong>{progress.accuracyPercent}%</strong></div>
        <div><span>Tendance</span><strong className="progressTrend">{trendLabel}</strong></div>
      </div>
      <div className="progressSection">
        <div className="progressSectionTitle"><h3>Maîtrise par chapitre</h3><span>Priorités du coach</span></div>
        <div className="chapterProgressList">{chapters.map(chapter => (
          <article className="chapterProgressItem" key={chapter.chapterId}>
            <div className="chapterProgressTop"><strong>{chapterNames[chapter.chapterId] ?? chapter.chapterId}</strong><span className={`masteryStatus status-${chapter.status}`}>{statusLabels[chapter.status]}</span></div>
            <div className="masteryTrack"><span style={{ width: `${chapter.masteryPercent}%` }}/></div>
            <div className="chapterProgressMeta"><span>{chapter.masteryPercent}% · confiance {chapter.confidence === "high" ? "élevée" : chapter.confidence === "medium" ? "moyenne" : "faible"}</span><span>{chapter.validAttemptCount} réponses · {chapter.sessionCount} sessions</span></div>
          </article>
        ))}</div>
      </div>
      <div className="progressTwoColumns">
        <div className="progressSection"><div className="progressSectionTitle"><h3>Erreurs à travailler</h3><span>Auto-déclarées</span></div>
          {recurringErrors.length ? recurringErrors.slice(0, 4).map(([category, count]) => <div className="errorProgressRow" key={category}><span>{errorLabels[category as LearningErrorCategory]}</span><strong>{count}</strong></div>) : <p className="demoMuted">Aucune erreur déclarée.</p>}
        </div>
        <div className="progressSection"><div className="progressSectionTitle"><h3>Prochaines révisions</h3><span>{due.length} à revoir</span></div>
          {due.length ? due.slice(0, 4).map(chapter => <div className="revisionProgressRow" key={chapter.chapterId}><strong>{chapterNames[chapter.chapterId] ?? chapter.chapterId}</strong><span>{chapter.nextReviewOn < "2026-12-05" ? "En retard" : dateLabel(chapter.nextReviewOn)}</span></div>) : <p className="demoMuted">Aucune révision échue.</p>}
        </div>
      </div>
      <div className="progressSection"><div className="progressSectionTitle"><h3>Historique récent</h3><span>{progress.history.length} tentatives conservées</span></div>
        <div className="attemptHistory">{recent.map(attempt => <div className="attemptHistoryRow" key={attempt.id}>
          <span className={attempt.correct ? "attemptMark good" : "attemptMark bad"}>{attempt.correct ? "✓" : "×"}</span>
          <div><strong>{chapterNames[attempt.chapterId] ?? attempt.chapterId}</strong><span>Question {attempt.questionId} · version {attempt.questionVersion}</span></div>
          <time>{dateLabel(attempt.date)}</time>
        </div>)}</div>
      </div>
      <p className="progressFootnote">Données de démonstration fictives. Les catégories d’erreur sont déclarées par le candidat et ne remplacent pas l’analyse pédagogique.</p>
    </section>
  );
}
