import { BlurredPanel, DemoShell } from "../demo-shell";

export default function AdminDemoPage() {
  return (
    <DemoShell kind="ADMINISTRATION" title="Piloter les contenus et la qualité" description="Aperçu de l’environnement de gestion pédagogique : contenus, banque de questions, relectures et suivi qualité. Cet espace ne donne aucun droit administrateur réel.">
      <nav className="demoNav"><span>Tableau de bord</span><span>Candidats</span><span>Parcours</span><span>Banque QCM</span><span>Cours</span><span>Validation éditoriale</span><span>Signalements</span></nav>
      <div className="demoGrid">
        <section className="demoCard"><h2>Contenus pédagogiques</h2><div className="metricRow"><span>Questions fictives</span><strong>—</strong></div><div className="metricRow"><span>À relire</span><strong>—</strong></div></section>
        <section className="demoCard"><h2>Contrôle qualité</h2><div className="metricRow"><span>Sources à vérifier</span><strong>—</strong></div><div className="metricRow"><span>Signalements</span><strong>—</strong></div></section>
        <section className="demoCard"><h2>Accès</h2><div className="metricRow"><span>Mode</span><strong>Lecture seule</strong></div><div className="metricRow"><span>Données</span><strong>Fictives</strong></div></section>
        <BlurredPanel title="Banque de questions et gestion des parcours"><div className="metricRow"><span>QCM · Mathématiques</span><strong>Brouillon</strong></div><div className="metricRow"><span>QCM · Culture SPV</span><strong>À relire</strong></div><div className="metricRow"><span>Sources réglementaires</span><strong>À vérifier</strong></div></BlurredPanel>
        <BlurredPanel title="Workflow de validation éditoriale"><div className="metricRow"><span>Brouillon → Relecture → Validation</span><strong>En attente</strong></div><div className="fakeBar"/><div className="fakeBar mid"/></BlurredPanel>
        <BlurredPanel title="Suivi des signalements et qualité"><div className="fakeBar"/><div className="fakeBar short"/><div className="fakeTile"/></BlurredPanel>
      </div>
    </DemoShell>
  );
}
