"use client";
import { useCallback, useEffect, useMemo, useState } from "react";

type ProgramSession = { id: string; date: string; title: string; type: string; durationMinutes: number; chapterId?: string };
type Proposal = {
  id: string; status: "pending_approval" | "approved" | "superseded";
  program: { track: string; startDate: string; examDate: string; weeks: { weekNumber: number; phase: string; startDate: string; endDate: string; plannedMinutes: number; availableMinutes: number; sessions: ProgramSession[] }[]; totalPlannedMinutes: number; totalAvailableMinutes: number; warnings: string[]; unscheduledChapterIds: string[] };
};
async function readJson(response: Response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error?.message || "Une erreur est survenue.");
  return payload.data;
}
function duration(value: number) {
  return value >= 60 ? `${Math.floor(value / 60)} h${value % 60 ? ` ${value % 60}` : ""}` : `${value} min`;
}
export function CandidateProgramWorkspace() {
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const data = await readJson(await fetch("/api/candidate/program", { credentials: "same-origin", cache: "no-store" }));
      setProposal(data as Proposal | null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible de charger le programme."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const sessions = useMemo(() => proposal?.program.weeks.flatMap(week => week.sessions) ?? [], [proposal]);
  async function generate() {
    setBusy(true); setError("");
    try {
      const data = await readJson(await fetch("/api/candidate/program", { method: "POST", credentials: "same-origin" }));
      setProposal(data as Proposal);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible de générer le programme."); }
    finally { setBusy(false); }
  }
  async function approve() {
    if (!proposal || proposal.status !== "pending_approval") return;
    setBusy(true); setError("");
    try {
      const data = await readJson(await fetch(`/api/candidate/program/${proposal.id}/approve`, { method: "POST", credentials: "same-origin" }));
      setProposal(data as Proposal);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible de valider le programme."); }
    finally { setBusy(false); }
  }
  return (
    <main className="authShell">
      <header className="authTop"><a className="brand" href="/">CAPORAL<span>SPP</span></a><a className="backLink" href="/candidat/qcm">Mon espace candidat</a></header>
      <section className="authPanel programPanel">
        <p className="eyebrow">TON PARCOURS · PROGRAMME PERSONNALISÉ</p>
        <h1>Ton programme de préparation.</h1>
        <p className="authIntro">Un premier planning construit à partir de tes disponibilités, de ta date de concours et de ton diagnostic. Tu gardes la main : il ne devient actif qu'après ta validation.</p>
        {loading ? <p className="onboardingHint" role="status">Chargement de ton programme…</p> : null}
        {error ? <p className="authError" role="alert">{error}</p> : null}
        {!loading && !proposal ? (
          <div className="programEmpty">
            <h2>Prêt à organiser tes révisions ?</h2>
            <p>Termine ton diagnostic initial et renseigne une date prévisionnelle de concours pour générer ton premier programme.</p>
            <div className="programActions">
              <a className="backLink" href="/candidat/diagnostic">Accéder au diagnostic</a>
              <button className="primaryButton" type="button" disabled={busy} onClick={() => void generate()}>{busy ? "Génération…" : "Générer mon programme"}</button>
            </div>
          </div>
        ) : null}
        {proposal ? (
          <>
            <div className="programStatus">
              <span>{proposal.status === "approved" ? "Programme validé" : proposal.status === "pending_approval" ? "Proposition à valider" : "Ancienne proposition"}</span>
              <strong>{proposal.program.weeks.length} semaines</strong>
            </div>
            <div className="programKpis">
              <div><small>Du</small><strong>{proposal.program.startDate}</strong></div>
              <div><small>Concours</small><strong>{proposal.program.examDate}</strong></div>
              <div><small>Temps planifié</small><strong>{duration(proposal.program.totalPlannedMinutes)}</strong></div>
              <div><small>Disponibilité totale</small><strong>{duration(proposal.program.totalAvailableMinutes)}</strong></div>
            </div>
            {proposal.program.warnings.length || proposal.program.unscheduledChapterIds.length ? (
              <div className="programWarnings"><strong>Points à prendre en compte</strong>
                {proposal.program.warnings.map((warning, index) => <p key={index}>{warning}</p>)}
                {proposal.program.unscheduledChapterIds.length ? <p>Chapitres non planifiés : {proposal.program.unscheduledChapterIds.join(", ")}</p> : null}
              </div>
            ) : null}
            <div className="programWeeks">
              {proposal.program.weeks.map(week => (
                <article className="programWeek" key={week.weekNumber}>
                  <header><div><small>Semaine {week.weekNumber} · {week.phase}</small><strong>{week.startDate} – {week.endDate}</strong></div><b>{duration(week.plannedMinutes)} / {duration(week.availableMinutes)}</b></header>
                  {week.sessions.length ? week.sessions.map(session => (
                    <div className="programSession" key={session.id}>
                      <div><strong>{session.title}</strong><small>{session.date} · {session.type}{session.chapterId ? ` · ${session.chapterId}` : ""}</small></div>
                      <b>{duration(session.durationMinutes)}</b>
                    </div>
                  )) : <p className="onboardingHint">Aucune séance planifiée cette semaine.</p>}
                </article>
              ))}
            </div>
            {proposal.status === "approved" ? (
              <div className="programApproval">
                <p>Ton programme est validé. Si tes objectifs ou tes disponibilités ont changé, tu peux générer une nouvelle proposition ; elle ne remplacera ce programme qu'après une nouvelle validation.</p>
                <div className="programActions"><button type="button" className="secondaryButton" disabled={busy} onClick={() => void generate()}>{busy ? "Génération…" : "Générer une nouvelle proposition"}</button></div>
              </div>
            ) : null}
            {proposal.status === "pending_approval" ? (
              <div className="programApproval">
                <p>Ce planning est une proposition. En le validant, tu confirmes qu'il correspond à tes disponibilités et à ton objectif de concours.</p>
                <div className="programActions">
                  <button type="button" className="primaryButton" disabled={busy} onClick={() => void approve()}>{busy ? "Validation…" : "Valider mon programme"}</button>
                  <button type="button" className="secondaryButton" disabled={busy} onClick={() => void generate()}>Régénérer une proposition</button>
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </section>
    </main>
  );
}
