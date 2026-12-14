"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type ProgramStatus = "proposed" | "approved" | "rejected" | "archived";
type ProgramSession = { id: string; date: string; title: string; type: string; durationMinutes: number; priority: number };
type ProgramWeek = { weekNumber: number; phase: string; startDate: string; endDate: string; plannedMinutes: number; availableMinutes: number; sessions: ProgramSession[] };
type ProgramSnapshot = {
  track: "external-classic" | "external-spv";
  startDate: string;
  examDate: string;
  generatedAtVersion: number;
  weeks: ProgramWeek[];
  totalPlannedMinutes: number;
  totalAvailableMinutes: number;
  warnings: string[];
  unscheduledChapterIds: string[];
  unscheduledReviewChapterIds: string[];
  unscheduledMockExamWeeks: number[];
  unscheduledOralPracticeWeeks: number[];
};
type CandidateProgramRecord = {
  id: string; planVersion: number; status: ProgramStatus; targetExamDate: string;
  startDate: string; catalogVersion: string; createdAt: string; approvedAt?: string;
  program: ProgramSnapshot;
};
type CandidateProgramSessionState = {
  programId: string; sessionId: string; status: "pending" | "completed" | "missed" | "skipped";
  originalDate: string; scheduledDate: string; title: string; sessionType: string; durationMinutes: number;
  actualDurationMinutes?: number; completedAt?: string; updatedAt: string;
};
type ProgramData = {
  track: "external-classic" | "external-spv";
  preparationId: string;
  targetExamDate: string | null;
  diagnosticCompleted: boolean;
  proposed: CandidateProgramRecord | null;
  approved: CandidateProgramRecord | null;
  sessionStates: CandidateProgramSessionState[];
  history: CandidateProgramRecord[];
};
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "same-origin", headers: { "content-type": "application/json", ...init?.headers } });
  const payload = await response.json().catch(() => null) as { data?: T; error?: { message?: string } } | null;
  if (!response.ok) {
    if (response.status === 401) throw new Error("Connecte-toi pour accéder à ton programme.");
    throw new Error(payload?.error?.message || "Impossible de charger ton programme.");
  }
  return payload?.data as T;
}
const phaseLabels: Record<string, string> = {
  foundations: "Fondations", application: "Mise en pratique", consolidation: "Consolidation", "final-review": "Dernière ligne droite"
};
const sessionTypeLabels: Record<string, string> = {
  learning: "Apprentissage", practice: "Entraînement", review: "Révision", "mock-exam": "Examen blanc", "oral-practice": "Oral"
};
function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(new Date(`${value}T12:00:00`));
}
export function CandidateProgram() {
  const router = useRouter();
  const [data, setData] = useState<ProgramData | null>(null);
  const [targetDate, setTargetDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actualDurations, setActualDurations] = useState<Record<string, number>>({});
  useEffect(() => {
    let alive = true;
    request<ProgramData>("/api/candidate/program")
      .then(result => { if (alive) { setData(result); setTargetDate(result.targetExamDate || ""); } })
      .catch(reason => {
        const message = reason instanceof Error ? reason.message : "Erreur de chargement.";
        if (message.includes("préparation") || message.includes("Préparation")) router.replace("/candidat/onboarding");
        else if (alive) setError(message);
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [router]);

  async function generate() {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await request<{ program: CandidateProgramRecord; mockExamPolicyIncluded: boolean }>("/api/candidate/program/generate", {
        method: "POST", body: JSON.stringify(targetDate ? { targetExamDate: targetDate } : {})
      });
      setData(previous => previous ? {
        ...previous, targetExamDate: result.program.targetExamDate, diagnosticCompleted: true,
        proposed: result.program,
        history: [result.program, ...previous.history]
      } : previous);
      setNotice("Ta proposition est prête. Elle ne devient active qu'après ton approbation.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible de générer le programme."); }
    finally { setBusy(false); }
  }
  async function updateSessionStatus(programId: string, sessionId: string, status: "completed" | "missed" | "skipped", actualDurationMinutes?: number) {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await request<{ sessionState: CandidateProgramSessionState }>("/api/candidate/program/session-status", {
        method: "POST", body: JSON.stringify({ programId, sessionId, status, ...(status === "completed" && actualDurationMinutes ? { actualDurationMinutes } : {}) })
      });
      setData(previous => previous ? {
        ...previous,
        sessionStates: previous.sessionStates.map(item => item.sessionId === sessionId ? result.sessionState : item)
      } : previous);
      setNotice(status === "completed" ? "Séance enregistrée comme réalisée." : status === "missed" ? "Séance marquée comme manquée. Elle n'est pas replanifiée automatiquement." : "Séance ignorée.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible de mettre à jour la séance."); }
    finally { setBusy(false); }
  }
  async function decide(decision: "approve" | "reject") {
    if (!data?.proposed || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await request<{ program: CandidateProgramRecord; sessionStates: CandidateProgramSessionState[] }>("/api/candidate/program/decision", {
        method: "POST", body: JSON.stringify({ programId: data.proposed.id, decision })
      });
      const updated = result.program;
      setData(previous => previous ? {
        ...previous,
        proposed: null,
        approved: decision === "approve" ? updated : previous.approved,
        sessionStates: result.sessionStates,
        history: previous.history.map(item => item.id === updated.id ? updated : item).map(item =>
          decision === "approve" && previous.approved?.id === item.id ? { ...item, status: "archived" as const } : item
        )
      } : previous);
      setNotice(decision === "approve" ? "Programme approuvé : il devient ton programme actif." : "Proposition refusée. Ton programme actif, s'il existe, n'a pas été modifié.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer ta décision."); }
    finally { setBusy(false); }
  }
  function renderProgram(record: CandidateProgramRecord, proposed: boolean) {
    const program = record.program;
    const states = !proposed && data?.approved?.id === record.id ? data.sessionStates : [];
    const completedCount = states.filter(state => state.status === "completed").length;
    return (
      <section className="qcmCard candidateProgramCard" key={record.id}>
        <div className="candidateProgramHeading">
          <div><p className="eyebrow">{proposed ? "PROPOSITION À VALIDER" : "PROGRAMME ACTIF"} · VERSION {record.planVersion}</p><h2>{proposed ? "Voici ton programme prévisionnel." : "Ton programme approuvé."}</h2></div>
          <span className={proposed ? "candidateProgramStatus proposed" : "candidateProgramStatus"}>{proposed ? "En attente" : "Approuvé"}</span>
        </div>
        <div className="candidateProgramStats">
          <div><strong>{program.weeks.length}</strong><span>semaines</span></div>
          <div><strong>{Math.round(program.totalPlannedMinutes / 60)} h</strong><span>travail planifié</span></div>
          <div><strong>{formatDate(record.targetExamDate)}</strong><span>date cible</span></div>
          {!proposed && <div><strong>{completedCount}/{states.length}</strong><span>séances réalisées</span></div>}
        </div>
        <p className="diagnosticDisclaimer">Programme généré à partir de tes disponibilités et de ton auto-positionnement déclaratif. Celui-ci oriente les priorités, mais ne constitue pas une mesure de maîtrise. Les séances manquées ne sont pas décalées automatiquement ; leur replanification fera l’objet d’une étape ultérieure.</p>
        {program.warnings.length > 0 && <div className="candidateProgramWarnings"><strong>Points de vigilance</strong><ul>{program.warnings.map((warning,index)=><li key={index}>{warning}</li>)}</ul></div>}
        {(program.unscheduledChapterIds.length > 0 || program.unscheduledReviewChapterIds.length > 0 || program.unscheduledMockExamWeeks.length > 0) && (
          <div className="candidateProgramWarnings"><strong>Éléments non planifiés</strong><p>{program.unscheduledChapterIds.length} chapitre(s), {program.unscheduledReviewChapterIds.length} révision(s), {program.unscheduledMockExamWeeks.length} examen(s) blanc(s).</p></div>
        )}
        <div className="candidateProgramWeeks">
          {program.weeks.map(week => (
            <details className="candidateProgramWeek" key={week.weekNumber}>
              <summary><span>Semaine {week.weekNumber} · {phaseLabels[week.phase] || week.phase}</span><strong>{week.plannedMinutes} min</strong><small>{formatDate(week.startDate)} – {formatDate(week.endDate)}</small></summary>
              {week.sessions.length ? <ul>{week.sessions.map(session => <li key={session.id} className="candidateProgramSession">
                <span><strong>{formatDate(session.date)}</strong> · {session.title}<small>{sessionTypeLabels[session.type] || session.type}</small>
                  {!proposed && states.find(state => state.sessionId === session.id) && <small className={`candidateSessionStatus ${states.find(state => state.sessionId === session.id)?.status}`}>
                    {({ pending: "À faire", completed: "Réalisée", missed: "Manquée · à replanifier", skipped: "Ignorée" } as const)[states.find(state => state.sessionId === session.id)!.status]}
                  </small>}
                </span>
                <div className="candidateSessionActions">
                  <b>{session.durationMinutes} min</b>
                  {!proposed && states.find(state => state.sessionId === session.id)?.status === "pending" && <>
                    <label className="candidateSessionDuration">Durée réelle (min)
                      <input type="number" min="1" max="480" value={actualDurations[session.id] ?? session.durationMinutes} onChange={event => setActualDurations(current => ({ ...current, [session.id]: Number(event.target.value) }))} />
                    </label>
                    <button type="button" className="candidateSessionButton" disabled={busy || (actualDurations[session.id] !== undefined && (!Number.isInteger(actualDurations[session.id]) || actualDurations[session.id] < 1 || actualDurations[session.id] > 480))} onClick={() => updateSessionStatus(record.id, session.id, "completed", actualDurations[session.id] ?? session.durationMinutes)}>Terminée</button>
                    <button type="button" className="candidateSessionButton" disabled={busy} onClick={() => updateSessionStatus(record.id, session.id, "missed")}>Manquée</button>
                    <button type="button" className="candidateSessionButton" disabled={busy} onClick={() => updateSessionStatus(record.id, session.id, "skipped")}>Ignorer</button>
                  </>}
                  {!proposed && states.find(state => state.sessionId === session.id)?.status === "missed" && <>
                    <label className="candidateSessionDuration">Durée réelle (min)
                      <input type="number" min="1" max="480" value={actualDurations[session.id] ?? session.durationMinutes} onChange={event => setActualDurations(current => ({ ...current, [session.id]: Number(event.target.value) }))} />
                    </label>
                    <button type="button" className="candidateSessionButton" disabled={busy || (actualDurations[session.id] !== undefined && (!Number.isInteger(actualDurations[session.id]) || actualDurations[session.id] < 1 || actualDurations[session.id] > 480))} onClick={() => updateSessionStatus(record.id, session.id, "completed", actualDurations[session.id] ?? session.durationMinutes)}>Rattrapée</button>
                    <button type="button" className="candidateSessionButton" disabled={busy} onClick={() => updateSessionStatus(record.id, session.id, "skipped")}>Ignorer</button>
                  </>}
                  {!proposed && states.find(state => state.sessionId === session.id)?.status === "completed" && <small>Durée : {states.find(state => state.sessionId === session.id)?.actualDurationMinutes} min</small>}
                </div>
              </li>)}</ul> : <p className="onboardingHint">Aucune séance planifiée cette semaine.</p>}
            </details>
          ))}
        </div>
        {proposed && <div className="heroActions candidateProgramDecision">
          <button type="button" className="secondaryLink" disabled={busy} onClick={() => decide("reject")}>Refuser cette proposition</button>
          <button type="button" className="primaryLink" disabled={busy} onClick={() => decide("approve")}>{busy ? "Enregistrement…" : "Approuver mon programme"}</button>
        </div>}
      </section>
    );
  }

  return (
    <main className="qcmShell">
      <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><Link className="backLink" href="/candidat/qcm">Mon espace QCM</Link></header>
      <section className="qcmIntro">
        <p className="eyebrow">ESPACE CANDIDAT · PLANIFICATION</p>
        <h1>Ton programme de préparation.</h1>
        <p>Une proposition construite à partir de ta voie, de tes disponibilités et de ton auto-positionnement. Tu gardes la décision finale.</p>
        {data && <p className="diagnosticTrack">{data.track === "external-classic" ? "Concours externe classique" : "Concours externe réservé aux SPV"}</p>}
      </section>
      {loading ? <section className="qcmCard"><p>Chargement de ton programme…</p></section> : error && !data ? <section className="qcmCard"><p className="authError" role="alert">{error}</p><Link className="secondaryLink" href="/candidat/diagnostic">Revenir au diagnostic</Link></section> : data && (
        <>
          {error && <p className="authError" role="alert">{error}</p>}
          {notice && <p className="diagnosticDisclaimer" role="status">{notice}</p>}
          {data.proposed && renderProgram(data.proposed, true)}
          {data.approved && renderProgram(data.approved, false)}
          {data.history.filter(item => item.status === "archived" || item.status === "rejected").length > 0 && (
            <section className="qcmCard candidateProgramGenerate">
              <p className="eyebrow">HISTORIQUE</p>
              <h2>Versions précédentes</h2>
              <ul className="candidateProgramHistory">
                {data.history.filter(item => item.status === "archived" || item.status === "rejected").map(item => (
                  <li key={item.id}>
                    <span><strong>Version {item.planVersion}</strong><small>{item.status === "archived" ? "Ancien programme approuvé" : "Proposition refusée"} · cible {formatDate(item.targetExamDate)}</small></span>
                    <small>{formatDate(item.createdAt.slice(0,10))}</small>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!data.proposed && !data.diagnosticCompleted && (
            <section className="qcmCard candidateProgramGenerate">
              <p className="eyebrow">AUTO-POSITIONNEMENT REQUIS</p>
              <h2>Compléter ton point de départ</h2>
              <p>Le programme initial s’appuie sur ton auto-positionnement. Termine-le avant de générer une proposition.</p>
              <Link className="primaryLink" href="/candidat/diagnostic">Faire mon auto-positionnement</Link>
            </section>
          )}
          {!data.proposed && data.diagnosticCompleted && (
            <section className="qcmCard candidateProgramGenerate">
              <p className="eyebrow">{data.approved ? "ÉVOLUTION DU PROGRAMME" : "PROCHAINE ÉTAPE"}</p>
              <h2>{data.approved ? "Faire une nouvelle proposition" : "Générer ton premier programme"}</h2>
              <p>La génération est possible après un auto-positionnement complet. Une date cible est nécessaire pour construire les semaines jusqu'au concours.</p>
              <label htmlFor="candidate-program-date">Date cible de ce programme</label>
              <input id="candidate-program-date" type="date" value={targetDate} min={new Date().toISOString().slice(0,10)} onChange={event => setTargetDate(event.target.value)}  />
              {data.targetExamDate && <p className="onboardingHint">Tu peux ajuster cette date avant chaque nouvelle proposition. La date de ton profil n’est pas modifiée.</p>}
              <button className="primaryLink" type="button" disabled={busy || !targetDate} onClick={generate}>{busy ? "Génération…" : "Générer une proposition"}</button>
            </section>
          )}
          <p className="diagnosticDisclaimer">L'approbation enregistre la version du programme et son historique. Le suivi d'exécution des séances sera une étape distincte : aucune séance n'est marquée comme réalisée automatiquement.</p>
          <div className="heroActions"><Link className="secondaryLink" href="/candidat/qcm">Retour aux QCM</Link><Link className="secondaryLink" href="/candidat/diagnostic">Mon auto-positionnement</Link></div>
        </>
      )}
    </main>
  );
}
