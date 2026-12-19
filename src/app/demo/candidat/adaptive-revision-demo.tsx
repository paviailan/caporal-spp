"use client";

import { useState } from "react";
import { createAdaptiveRevisionProposal } from "../../../planning/assessment-planning";
import { applyProposalDecision } from "../../../planning/engine";
import type { LearningProgress } from "../../../planning/learning-progress";
import type { PlanningInput, PlanningTask } from "../../../planning/types";

const activeTasks: PlanningTask[] = [{
  id: "demo-reading-session",
  track: "external-classic",
  title: "Lecture et analyse de dossier",
  scheduledDate: "2026-12-08",
  durationMinutes: 30,
  priority: 65,
  required: false,
  status: "planned"
}];

const planningInput: PlanningInput = {
  proposalId: "demo-adaptive-revision",
  sourcePlanVersion: 3,
  track: "external-classic",
  weekStart: "2026-12-07",
  availableMinutes: 120,
  tasks: activeTasks
};

const taskOptions = {
  "MATH-01": {
    id: "demo-review-math-01",
    title: "Renforcer les calculs",
    scheduledDate: "2026-12-09",
    durationMinutes: 25
  },
  "MATH-02": {
    id: "demo-review-math-02",
    title: "Revoir les fractions",
    scheduledDate: "2026-12-10",
    durationMinutes: 20
  }
};

const chapterNames: Record<string, string> = {
  "MATH-01": "Nombres et calculs",
  "MATH-02": "Fractions"
};

export function AdaptiveRevisionDemo({ progress }: { progress: LearningProgress }) {
  const result = createAdaptiveRevisionProposal(progress, planningInput, taskOptions);
  const [selectedIds, setSelectedIds] = useState<string[]>(
    () => result.recommendations.filter(item => item.scheduledInProposal).map(item => item.taskId)
  );
  const [decision, setDecision] = useState<"pending" | "accepted" | "partial" | "rejected">("pending");
  const [appliedTasks, setAppliedTasks] = useState<PlanningTask[] | null>(null);

  function toggleTask(taskId: string) {
    setSelectedIds(current => current.includes(taskId)
      ? current.filter(id => id !== taskId)
      : [...current, taskId]);
  }

  function acceptAll() {
    const applied = applyProposalDecision(activeTasks, planningInput.sourcePlanVersion, result.proposal, { type: "accept-all" });
    setAppliedTasks(applied.tasks);
    setDecision("accepted");
  }

  function acceptSelected() {
    const applied = applyProposalDecision(activeTasks, planningInput.sourcePlanVersion, result.proposal, {
      type: "accept-selected",
      changeIds: selectedIds
    });
    setAppliedTasks(applied.tasks);
    setDecision("partial");
  }

  function reject() {
    const applied = applyProposalDecision(activeTasks, planningInput.sourcePlanVersion, result.proposal, { type: "reject" });
    setAppliedTasks(applied.tasks);
    setDecision("rejected");
  }

  return (
    <section className="demoCard full adaptiveRevisionDemo">
      <div className="practiceHeading">
        <div><p className="eyebrow">COACH ADAPTATIF · SIMULATION</p><h2>Une proposition de révision</h2></div>
        <span className="demoPill">À valider</span>
      </div>
      <p className="demoMuted">À partir des résultats fictifs, le coach propose de renforcer deux chapitres. Il explique chaque recommandation et vérifie le temps disponible avant de te demander ton accord.</p>

      <div className="adaptiveSummary">
        <div><span>Temps disponible</span><strong>{result.proposal.availableMinutes} min</strong></div>
        <div><span>Temps proposé</span><strong>{result.proposal.plannedMinutes} min</strong></div>
        <div><span>Révisions retenues</span><strong>{result.recommendations.filter(item => item.scheduledInProposal).length}/{result.recommendations.length}</strong></div>
      </div>

      <div className="adaptiveReviewList">
        {result.recommendations.map(item => (
          <article className="adaptiveReviewItem" key={item.chapterId}>
            <label className="adaptiveReviewChoice">
              <input
                type="checkbox"
                checked={selectedIds.includes(item.taskId)}
                disabled={decision !== "pending" || !item.scheduledInProposal}
                onChange={() => toggleTask(item.taskId)}
              />
              <span><strong>{chapterNames[item.chapterId] ?? item.chapterId}</strong><small>{item.accuracyPercent}% de réussite · confiance {item.confidence === "high" ? "élevée" : item.confidence === "medium" ? "moyenne" : "faible"}</small></span>
              <b>{item.scheduledInProposal ? taskOptions[item.chapterId as keyof typeof taskOptions].durationMinutes + " min" : "À replanifier"}</b>
            </label>
            <p>{item.reason}</p>
          </article>
        ))}
        {result.recommendations.length === 0 && <p className="demoMuted">Aucune révision échue à proposer pour le moment.</p>}
      </div>

      {result.proposal.alerts.map(alert => <p className="adaptiveAlert" key={alert}>{alert}</p>)}

      {decision === "pending" ? (
        <div className="adaptiveActions">
          <button type="button" className="adaptiveAccept" onClick={acceptAll} disabled={!result.recommendations.some(item => item.scheduledInProposal)}>Tout accepter</button>
          <button type="button" className="adaptivePartial" onClick={acceptSelected} disabled={selectedIds.length === 0}>Valider ma sélection</button>
          <button type="button" className="adaptiveReject" onClick={reject}>Refuser</button>
        </div>
      ) : (
        <div className={`adaptiveDecision decision-${decision}`}>
          <strong>{decision === "accepted" ? "Proposition acceptée" : decision === "partial" ? "Sélection validée" : "Proposition refusée"}</strong>
          <p>{decision === "rejected"
            ? "Le programme actif est resté inchangé."
            : `${appliedTasks?.filter(task => task.id.startsWith("demo-review-")).length ?? 0} révision(s) ajoutée(s) à la simulation du programme.`}</p>
          <button type="button" className="adaptiveReset" onClick={() => { setDecision("pending"); setAppliedTasks(null); }}>Revoir la proposition</button>
        </div>
      )}
      <p className="progressFootnote">Démonstration locale avec données fictives. Aucun planning réel n’est modifié ni enregistré.</p>
    </section>
  );
}
