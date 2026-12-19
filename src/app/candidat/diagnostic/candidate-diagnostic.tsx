"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Level = "not-started" | "beginner" | "developing" | "comfortable";
type ResponseItem = { chapterId: string; level: Level };
type Chapter = { id: string; title: string; objectives: string[]; importance: number; estimatedMinutes: number };
type Domain = { id: string; label: string; scope: "official-program" | "exam-skill-derived"; note: string; chapters: Chapter[] };
type DiagnosticData = {
  track: "external-classic" | "external-spv";
  catalogVersion: string;
  verifiedAt: string;
  totalChapters: number;
  domains: Domain[];
  diagnostic: { id: string; status: "in-progress" | "completed"; completedAt?: string } | null;
  responses: ResponseItem[];
  summary: {
    total: number; answered: number; completionPercent: number;
    byLevel: Record<Level, number>; focusChapterIds: string[]; disclaimer: string;
  };
};
const levels: { value: Level; label: string }[] = [
  { value: "not-started", label: "Je n'ai pas encore étudié ces notions" },
  { value: "beginner", label: "J'ai quelques bases, mais je manque de repères" },
  { value: "developing", label: "Je comprends l'essentiel, mais je dois m'entraîner" },
  { value: "comfortable", label: "Je suis plutôt à l'aise sur ces notions" }
];
async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "same-origin", headers: { "content-type": "application/json", ...init?.headers } });
  const payload = await response.json().catch(() => null) as { data?: T; error?: { message?: string } } | null;
  if (!response.ok) {
    if (response.status === 401) throw new Error("Connecte-toi pour accéder à ton diagnostic.");
    throw new Error(payload?.error?.message || "Impossible de charger le diagnostic.");
  }
  return payload?.data as T;
}
export function CandidateDiagnostic() {
  const router = useRouter();
  const [data, setData] = useState<DiagnosticData | null>(null);
  const [answers, setAnswers] = useState<Record<string, Level>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [restarting, setRestarting] = useState(false);
  const chapters = useMemo(() => data?.domains.flatMap(domain => domain.chapters) ?? [], [data]);
  const answeredCount = Object.keys(answers).length;
  const isCompleted = data?.diagnostic?.status === "completed" && !restarting;

  useEffect(() => {
    let alive = true;
    api<DiagnosticData>("/api/candidate/diagnostic")
      .then(result => {
        if (!alive) return;
        setData(result);
        setAnswers(Object.fromEntries(result.responses.map(response => [response.chapterId, response.level])));
      })
      .catch(reason => {
        if (!alive) return;
        const message = reason instanceof Error ? reason.message : "Erreur de chargement.";
        if (message.includes("préparation") || message.includes("Préparation")) router.replace("/candidat/onboarding");
        else setError(message);
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [router]);

  function updateAnswer(chapterId: string, level: Level) {
    setAnswers(current => ({ ...current, [chapterId]: level }));
  }
  async function save(complete: boolean) {
    if (!data || busy) return;
    setBusy(true); setError("");
    try {
      const responses = Object.entries(answers).map(([chapterId, level]) => ({ chapterId, level }));
      const result = await api<DiagnosticData>("/api/candidate/diagnostic", {
        method: "POST", body: JSON.stringify({ complete, responses })
      });
      setData(result);
      setAnswers(Object.fromEntries(result.responses.map(response => [response.chapterId, response.level])));
      setRestarting(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer tes réponses.");
    } finally { setBusy(false); }
  }
  const titleById = new Map(chapters.map(chapter => [chapter.id, chapter.title]));

  return (
    <main className="qcmShell">
      <header className="authTop">
        <Link className="brand" href="/">CAPORAL<span>SPP</span></Link>
        <Link className="backLink" href="/candidat/qcm">Mon espace QCM</Link>
      </header>
      <section className="qcmIntro">
        <p className="eyebrow">ESPACE CANDIDAT · POSITIONNEMENT INITIAL</p>
        <h1>Où en es-tu aujourd'hui ?</h1>
        <p>Indique ton ressenti pour chaque chapitre. Il n'y a pas de bonne ou de mauvaise réponse : l'objectif est de préparer un point de départ réaliste.</p>
        {data && <p className="diagnosticTrack">{data.track === "external-classic" ? "Concours externe classique" : "Concours externe réservé aux SPV"} · {data.totalChapters} chapitres</p>}
      </section>
      {loading ? <section className="qcmCard"><p>Chargement de ton auto-positionnement…</p></section> : error && !data ? <section className="qcmCard"><p className="authError" role="alert">{error}</p><Link className="secondaryLink" href="/candidat/onboarding">Configurer ma préparation</Link></section> : data && (
        <>
          {isCompleted ? (
            <section className="qcmCard diagnosticSummary">
              <p className="eyebrow">AUTO-POSITIONNEMENT ENREGISTRÉ</p>
              <h2>Ton point de départ est sauvegardé.</h2>
              <p>{data.summary.answered} chapitres renseignés sur {data.summary.total}.</p>
              <div className="diagnosticCounts">
                <span>À découvrir <strong>{data.summary.byLevel["not-started"]}</strong></span>
                <span>Bases à consolider <strong>{data.summary.byLevel.beginner}</strong></span>
                <span>En développement <strong>{data.summary.byLevel.developing}</strong></span>
                <span>À l'aise <strong>{data.summary.byLevel.comfortable}</strong></span>
              </div>
              <p className="diagnosticDisclaimer">{data.summary.disclaimer}</p>
              <h3>Chapitres à travailler en priorité</h3>
              {data.summary.focusChapterIds.length ? <ul>{data.summary.focusChapterIds.slice(0, 8).map(id => <li key={id}>{titleById.get(id) || id}</li>)}</ul> : <p>Aucun chapitre n'a été déclaré comme non étudié ou fragile. Les QCM permettront de vérifier ce ressenti.</p>}
              <div className="heroActions">
                <Link className="primaryLink" href="/candidat/programme">Construire mon programme</Link>
                <Link className="secondaryLink" href="/candidat/qcm">Commencer les QCM</Link>
                <button className="secondaryLink" type="button" onClick={() => { setRestarting(true); setAnswers({}); }}>Refaire mon auto-positionnement</button>
              </div>
            </section>
          ) : (
            <section className="diagnosticPanel">
              <div className="diagnosticProgress"><strong>{answeredCount}/{data.totalChapters}</strong><span>chapitres renseignés</span><div className="diagnosticProgressTrack"><span style={{ width: `${data.totalChapters ? answeredCount / data.totalChapters * 100 : 0}%` }} /></div></div>
              {data.domains.map(domain => (
                <section className="qcmCard diagnosticDomain" key={domain.id}>
                  <p className="eyebrow">{domain.scope === "official-program" ? "PROGRAMME RÉGLEMENTAIRE" : "COMPÉTENCE DE L'ÉPREUVE"}</p>
                  <h2>{domain.label}</h2>
                  <p>{domain.note}</p>
                  {domain.chapters.map(chapter => (
                    <div className="diagnosticChapter" key={chapter.id}>
                      <div><h3>{chapter.title}</h3><span>{chapter.estimatedMinutes} min indicatives</span></div>
                      <details><summary>Objectifs travaillés</summary><ul>{chapter.objectives.map(objective => <li key={objective}>{objective}</li>)}</ul></details>
                      <label htmlFor={`diagnostic-${chapter.id}`}>Ton ressenti</label>
                      <select id={`diagnostic-${chapter.id}`} value={answers[chapter.id] || ""} onChange={event => event.target.value && updateAnswer(chapter.id, event.target.value as Level)}>
                        <option value="">Choisir un niveau…</option>
                        {levels.map(level => <option value={level.value} key={level.value}>{level.label}</option>)}
                      </select>
                    </div>
                  ))}
                </section>
              ))}
              {error && <p className="authError" role="alert">{error}</p>}
              <section className="qcmCard diagnosticActions">
                <p>{answeredCount === data.totalChapters ? "Tu as renseigné tous les chapitres. Tu peux enregistrer ton auto-positionnement." : `Il te reste ${data.totalChapters - answeredCount} chapitre(s) à renseigner pour terminer.`}</p>
                <button className="secondaryLink" type="button" disabled={busy || answeredCount === 0} onClick={() => save(false)}>{busy ? "Enregistrement…" : "Enregistrer et reprendre plus tard"}</button>
                <button className="primaryLink" type="button" disabled={busy || answeredCount !== data.totalChapters} onClick={() => save(true)}>{busy ? "Enregistrement…" : "Terminer mon auto-positionnement"}</button>
              </section>
            </section>
          )}
        </>
      )}
    </main>
  );
}
