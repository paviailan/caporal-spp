import { BlurredPanel, DemoShell } from "../demo-shell";
import { QuestionPracticeDemo } from "./question-practice-demo";
import { LearningProgressDashboard } from "./learning-progress-dashboard";
import { AdaptiveRevisionDemo } from "./adaptive-revision-demo";
import { createCandidateProgressDemo } from "./progress-demo-data";
import { MockExamResultDemo } from "./mock-exam-result-demo";

export default function CandidateDemoPage() {
  const progress = createCandidateProgressDemo();
  return (
    <DemoShell kind="CANDIDAT" title="Ton espace de préparation" description="Découvre comment le coach organise ton travail, suit tes acquis et t’aide à garder le cap jusqu’au concours. Exemple fictif : parcours classique.">
      <nav className="demoNav"><span>Vue d’ensemble</span><span>Mon programme</span><span>Diagnostic</span><span>Entraînements</span><span>Progression</span><span>Préparation physique</span></nav>
      <div className="demoGrid">
        <section className="demoCard"><h2>Mon objectif</h2><div className="metricRow"><span>Parcours</span><strong>Classique</strong></div><div className="metricRow"><span>Échéance</span><strong>À définir</strong></div><div className="metricRow"><span>Rythme</span><strong>Personnalisé</strong></div></section>
        <section className="demoCard"><h2>Progression globale</h2><div className="blurStage"><div className="fakeContent"><div className="fakeBar"/><div className="fakeBar mid"/><div className="fakeBar short"/></div><div className="blurOverlay"><strong>Progression masquée</strong></div></div></section>
        <section className="demoCard"><h2>Prochaine étape</h2><p className="demoMuted">Le coach propose une prochaine séance selon ton diagnostic et tes disponibilités.</p><div className="fakeTile"/></section>
        <BlurredPanel title="Mon programme de la semaine"><div className="metricRow"><span>Mathématiques · Fractions</span><strong>25 min</strong></div><div className="metricRow"><span>Compréhension de texte</span><strong>30 min</strong></div><div className="metricRow"><span>Révision espacée</span><strong>20 min</strong></div></BlurredPanel>
        <BlurredPanel title="Diagnostic et entraînements"><div className="fakeBar"/><div className="fakeBar mid"/><div className="fakeBar short"/><div className="fakeTile"/></BlurredPanel>
      </div>
      <div className="demoGrid"><LearningProgressDashboard progress={progress}/></div>
      <div className="demoGrid"><AdaptiveRevisionDemo progress={progress}/></div>
      <div className="demoGrid"><QuestionPracticeDemo/></div>
      <div className="demoGrid"><MockExamResultDemo/></div>
    </DemoShell>
  );
}
