"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { CandidateDiagnosticRunner } from "./runner";

type Chapter = { chapterId: string; title: string; publishedQuestionCount: number; requiredQuestionCount: number; ready: boolean; missingQuestionCount: number };
type Objective = { objectiveId: string; title: string; publishedQuestionCount: number; requiredQuestionCount: number; ready: boolean };
type ObjectiveBlueprint = {
  coveragePercent: number;
  totalObjectives: number;
  readyObjectives: number;
  ready: boolean;
  blockingObjectiveIds: string[];
  notice: string;
  domains: { domainId: string; label: string; chapters: { chapterId: string; title: string; objectives: Objective[] }[] }[];
};
type Data = {
  objectiveBlueprint: ObjectiveBlueprint;
  track: "external-classic" | "external-spv";
  catalogVersion: string;
  minimumQuestionsPerChapter: number;
  totalChapters: number;
  readyChapters: number;
  totalPublishedQuestions: number;
  coveragePercent: number;
  ready: boolean;
  chapterReadinessReady: boolean;
  objectiveReadinessReady: boolean;
  domains: { domainId: string; label: string; totalChapters: number; readyChapters: number; chapters: Chapter[] }[];
  notice: string;
};
export function CandidateDiagnosticReadiness() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const onboardingResponse = await fetch("/api/candidate/onboarding", { credentials: "same-origin" });
        const onboarding = await onboardingResponse.json();
        if (onboardingResponse.status === 401) { window.location.assign("/connexion"); return; }
        if (!onboardingResponse.ok) throw new Error(onboarding?.error?.message || "Impossible de charger la préparation.");
        const track = onboarding?.data?.activePreparation?.track;
        if (track !== "external-classic" && track !== "external-spv") throw new Error("Aucune préparation active n'a été trouvée.");
        const response = await fetch(`/api/candidate/diagnostic/readiness?track=${track}`, { credentials: "same-origin" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload?.error?.message || "Impossible de vérifier le diagnostic.");
        if (active) setData(payload.data as Data);
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Une erreur est survenue.");
      } finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, []);
  return (
    <main className="qcmShell">
      <header className="appHeader">
        <Link className="brand" href="/">CAPORAL<span>SPP</span></Link>
        <Link className="backLink" href="/candidat/qcm">Retour à mon espace</Link>
      </header>
      <section className="qcmCard diagnosticPanel">
        <p className="eyebrow">TON PARCOURS · ÉVALUATION INITIALE</p>
        <h1>Diagnostic de départ</h1>
        <p className="authIntro">Avant de mesurer ton niveau, nous vérifions que la banque de questions couvre suffisamment chaque chapitre de ta voie de concours.</p>
        {loading ? <p>Vérification de la couverture pédagogique…</p> : error ? <p role="alert" className="authError">{error}</p> : data ? (
          <>
            <div className="diagnosticSummary">
              <strong>{data.coveragePercent}%</strong>
              <span>des chapitres disposent d'au moins {data.minimumQuestionsPerChapter} questions publiées.</span>
              <small>{data.readyChapters} / {data.totalChapters} chapitres couverts · {data.totalPublishedQuestions} questions publiées · catalogue {data.catalogVersion}</small>
            </div>
            <p className={data.ready ? "diagnosticStatus diagnosticStatusReady" : "diagnosticStatus diagnosticStatusBlocked"} role="status">
              {data.ready
                ? "La couverture minimale des chapitres et des objectifs est atteinte. Le lancement du diagnostic interactif reste à activer."
                : "Le diagnostic n'est pas encore lançable : la banque de questions doit être complétée et validée avant de mesurer ton niveau."}
            </p>
            <CandidateDiagnosticRunner track={data.track} enabled={data.ready} />
            {data.domains.map(domain => (
              <section className="diagnosticDomain" key={domain.domainId}>
                <div className="diagnosticDomainHeader"><h2>{domain.label}</h2><span>{domain.readyChapters}/{domain.totalChapters}</span></div>
                <ul>
                  {domain.chapters.map(chapter => (
                    <li key={chapter.chapterId}>
                      <span>{chapter.title}</span>
                      <small>{chapter.publishedQuestionCount}/{chapter.requiredQuestionCount} questions</small>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <section className="diagnosticDomain">
              <div className="diagnosticDomainHeader">
                <h2>Couverture des objectifs pédagogiques</h2>
                <span>{data.objectiveBlueprint.readyObjectives}/{data.objectiveBlueprint.totalObjectives}</span>
              </div>
              <p className="authIntro">
                {data.objectiveBlueprint.coveragePercent}% des objectifs disposent d'au moins une question publiée.
              </p>
              {data.objectiveBlueprint.domains.map(domain => (
                <section key={domain.domainId} className="diagnosticObjectiveDomain">
                  <h3>{domain.label}</h3>
                  {domain.chapters.map(chapter => (
                    <div key={chapter.chapterId} className="diagnosticObjectiveChapter">
                      <strong>{chapter.title}</strong>
                      <ul>
                        {chapter.objectives.map(objective => (
                          <li key={objective.objectiveId}>
                            <span>{objective.title}</span>
                            <small>{objective.publishedQuestionCount}/{objective.requiredQuestionCount} · {objective.ready ? "Couvert" : "À compléter"}</small>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              ))}
              <p className="onboardingHint">{data.objectiveBlueprint.notice}</p>
            </section>
            <p className="onboardingHint">{data.notice}</p>
          </>
        ) : null}
      </section>
    </main>
  );
}
