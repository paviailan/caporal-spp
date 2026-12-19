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
      <section className="qcmCard diagnosticReadinessPanel">
        <p className="eyebrow">TON PARCOURS · ÉVALUATION INITIALE</p>
        <h1>Préparation du diagnostic QCM objectif</h1>
        <p className="authIntro">Cette page contrôle la couverture de la banque QCM publiée pour ta voie de concours. Elle prépare un futur diagnostic objectif et ne remplace pas ton auto-positionnement déclaratif, déjà disponible.</p>
        {loading ? <p>Vérification de la couverture pédagogique…</p> : error ? <p role="alert" className="authError">{error} <Link href="/candidat/onboarding">Configurer ma préparation</Link></p> : data ? (
          <>
            <div className="diagnosticReadinessSummary">
              <strong>{data.coveragePercent}%</strong>
              <span>des chapitres disposent d'au moins {data.minimumQuestionsPerChapter} questions publiées.</span>
              <small>{data.readyChapters} / {data.totalChapters} chapitres couverts · {data.totalPublishedQuestions} questions publiées · catalogue {data.catalogVersion}</small>
            </div>
            <p className={data.ready ? "diagnosticReadinessStatus diagnosticReadinessStatusReady" : "diagnosticReadinessStatus diagnosticReadinessStatusBlocked"} role="status">
              {data.ready
                ? "La couverture minimale est atteinte. Le diagnostic QCM objectif reste à activer."
                : "Le diagnostic QCM objectif n'est pas encore lançable : chaque chapitre doit atteindre le seuil interne provisoire de deux questions publiées distinctes."}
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
            <p className="onboardingHint">{data.notice}</p>
            <div className="diagnosticReadinessLinks"><Link href="/candidat/diagnostic">Faire mon auto-positionnement initial</Link><Link href="/candidat/qcm">Retour aux QCM</Link></div>
          </>
        ) : null}
      </section>
    </main>
  );
}
