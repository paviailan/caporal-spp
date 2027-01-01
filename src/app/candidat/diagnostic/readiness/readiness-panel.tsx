"use client";
import { useEffect, useState } from "react";
import Link from "next/link";

type Chapter = { chapterId: string; title: string; publishedQuestionCount: number; requiredQuestionCount: number; ready: boolean; missingQuestionCount: number };
type Data = {
  track: "external-classic" | "external-spv";
  catalogVersion: string;
  minimumQuestionsPerChapter: number;
  totalChapters: number;
  readyChapters: number;
  totalPublishedQuestions: number;
  coveragePercent: number;
  ready: boolean;
  domains: { domainId: string; label: string; totalChapters: number; readyChapters: number; chapters: Chapter[] }[];
  chapterReadinessReady: boolean;
  objectiveReadinessReady: boolean;
  objectiveBlueprint: {
    minimumQuestionsPerObjective: number;
    totalObjectives: number;
    readyObjectives: number;
    coveragePercent: number;
    ready: boolean;
    domains: {
      domainId: string;
      label: string;
      chapters: { chapterId: string; title: string; objectives: {
        objectiveId: string; chapterId: string; title: string; publishedQuestionCount: number; requiredQuestionCount: number; ready: boolean;
      }[] }[];
    }[];
    blockingObjectiveIds: string[];
    notice: string;
  };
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
      <header className="authTop">
        <Link className="brand" href="/">CAPORAL<span>SPP</span></Link>
        <Link className="backLink" href="/candidat/qcm">Retour à mon espace</Link>
      </header>
      <section className="qcmCard diagnosticReadinessPanel">
        <p className="eyebrow">TON PARCOURS · ÉVALUATION INITIALE</p>
        <h1>Préparation du diagnostic QCM objectif</h1>
        <p className="authIntro">Cette page contrôle la couverture de la banque QCM publiée pour ta voie de concours. Elle ne remplace pas ton auto-positionnement déclaratif, déjà disponible.</p>
        {loading ? <p>Vérification de la couverture pédagogique…</p> : error ? <p role="alert" className="authError">{error} <Link href="/candidat/onboarding">Configurer ma préparation</Link></p> : data ? (
          <>
            <div className="diagnosticReadinessSummary">
              <strong>{data.coveragePercent}%</strong>
              <span>des chapitres disposent d'au moins {data.minimumQuestionsPerChapter} questions publiées.</span>
              <small>{data.readyChapters} / {data.totalChapters} chapitres couverts · {data.totalPublishedQuestions} questions publiées · catalogue {data.catalogVersion}</small>
            </div>
            <p className={data.ready ? "diagnosticReadinessStatus diagnosticReadinessStatusReady" : "diagnosticReadinessStatus diagnosticReadinessStatusBlocked"} role="status">
              {data.ready
                ? "La couverture minimale des chapitres et des objectifs est atteinte. Tu peux commencer le diagnostic."
                : "Le diagnostic interactif est bloqué tant que la couverture des chapitres et des objectifs pédagogiques n'est pas suffisante."}
            </p>
            <p className={data.chapterReadinessReady ? "diagnosticReadinessStatus diagnosticReadinessStatusReady" : "diagnosticReadinessStatus diagnosticReadinessStatusBlocked"}>
              {data.chapterReadinessReady ? "Couverture par chapitre : suffisante." : "Couverture par chapitre : incomplète."}
            </p>
            <p className={data.objectiveBlueprint.ready ? "diagnosticReadinessStatus diagnosticReadinessStatusReady" : "diagnosticReadinessStatus diagnosticReadinessStatusBlocked"} role="status">
              {data.objectiveBlueprint.ready
                ? "Chaque objectif pédagogique possède une couverture publiée suffisante."
                : `Couverture par objectif : ${data.objectiveBlueprint.readyObjectives}/${data.objectiveBlueprint.totalObjectives} objectifs atteignent le seuil interne.`}
            </p>
            {data.domains.map(domain => (
              <section className="diagnosticReadinessDomain" key={domain.domainId}>
                <div className="diagnosticReadinessDomainHeader"><h2>{domain.label}</h2><span>{domain.readyChapters}/{domain.totalChapters}</span></div>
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
            <section className="diagnosticReadinessDomain">
              <div className="diagnosticReadinessDomainHeader">
                <h2>Couverture par objectif pédagogique</h2>
                <span>{data.objectiveBlueprint.readyObjectives}/{data.objectiveBlueprint.totalObjectives}</span>
              </div>
              {data.objectiveBlueprint.domains.map(domain => (
                <section key={domain.domainId}>
                  <h3>{domain.label}</h3>
                  {domain.chapters.map(chapter => (
                    <div key={chapter.chapterId}>
                      <h4>{chapter.title}</h4>
                      <ul>
                        {chapter.objectives.map(objective => (
                          <li key={objective.objectiveId}>
                            <span>{objective.title}</span>
                            <small>{objective.publishedQuestionCount}/{objective.requiredQuestionCount} questions</small>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              ))}
            </section>
            <p className="onboardingHint">{data.notice}</p>
            <p className="onboardingHint">{data.objectiveBlueprint.notice}</p>
            {!data.ready&&<p className="onboardingHint">En attendant la validation experte des questions manquantes, tu peux utiliser les <Link href="/candidat/contenus-provisoires">fiches et QCM provisoires</Link> pour t’entraîner. Ils ne débloquent pas le diagnostic objectif et ne valident pas tes compétences.</p>}
            <div className="diagnosticReadinessLinks">{data.ready && <Link className="primaryLink" href="/candidat/diagnostic/assessment">Commencer le diagnostic</Link>}<Link href="/candidat/diagnostic">Faire mon auto-positionnement initial</Link><Link href="/candidat/qcm">Retour aux QCM</Link></div>
          </>
        ) : null}
      </section>
    </main>
  );
}
