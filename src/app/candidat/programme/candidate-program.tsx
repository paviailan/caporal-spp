"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { oralPracticeHref } from "@/planning/oral-practice";
import { CompetitionDateNotice } from "../components/competition-date-notice";

type ProgramStatus = "proposed" | "approved" | "rejected" | "archived";
type ProgramSession = { id: string; date: string; title: string; type: string; chapterId?: string; oralTopicId?: string; examPartId?: string; durationMinutes: number; priority: number };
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
  positioning?: { basis: "self-reported" | "mixed"; objectiveDiagnosticSessionId?: string };
  weeklyAdaptation?: { sourcePlanVersion: number; beforeMinutes: number; afterMinutes: number; budgetMinutes: number; additions: { sessionId: string; title: string; date: string; minutes: number; reason: string; replaces?: {title:string;minutes:number;reason:string} }[] };
};
type CandidateProgramRecord = {
  id: string; planVersion: number; status: ProgramStatus; targetExamDate: string;
  startDate: string; catalogVersion: string; createdAt: string; approvedAt?: string;
  program: ProgramSnapshot;
};
type SessionState = { programId: string; sessionId: string; status: "pending" | "completed" | "missed" | "skipped"; actualDurationMinutes?: number };
const sessionStatusLabels = { pending: "À faire", completed: "Terminée", missed: "Manquée", skipped: "Ignorée" };
type ProgramData = {
  track: "external-classic" | "external-spv";
  preparationId: string;
  targetExamDate: string | null;
  diagnosticCompleted: boolean;
  proposed: CandidateProgramRecord | null;
  approved: CandidateProgramRecord | null;
  history: CandidateProgramRecord[];
  sessionStates: SessionState[];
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
  const [editing, setEditing] = useState<string | null>(null);
  const [duration, setDuration] = useState("");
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

  async function generate(weekly = false) {
    if (busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await request<{ program: CandidateProgramRecord; mockExamPolicyIncluded: boolean }>("/api/candidate/program/generate", {
        method: "POST", body: JSON.stringify(weekly ? { mode: "weekly" } : targetDate ? { targetExamDate: targetDate } : {})
      });
      setData(previous => previous ? {
        ...previous, diagnosticCompleted: true,
        proposed: result.program,
        history: [result.program, ...previous.history]
      } : previous);
      setNotice("Ta proposition est prête. Elle ne devient active qu'après ton approbation.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible de générer le programme."); }
    finally { setBusy(false); }
  }
  async function decide(decision: "approve" | "reject") {
    if (!data?.proposed || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await request<{ program: CandidateProgramRecord; sessionStates: SessionState[] }>("/api/candidate/program/decision", {
        method: "POST", body: JSON.stringify({ programId: data.proposed.id, decision })
      });
      const updated = result.program;
      setData(previous => previous ? {
        ...previous,
        proposed: null,
        targetExamDate: decision === "approve" ? updated.targetExamDate : previous.targetExamDate,
        approved: decision === "approve" ? updated : previous.approved,
        sessionStates: result.sessionStates,
        history: previous.history.map(item => item.id === updated.id ? updated : item).map(item =>
          decision === "approve" && previous.approved?.id === item.id ? { ...item, status: "archived" as const } : item
        )
      } : previous);
      setTargetDate(decision === "approve" ? updated.targetExamDate : data.approved?.targetExamDate ?? data.targetExamDate ?? "");
      setNotice(decision === "approve" ? "Programme approuvé : il devient ton programme actif." : "Proposition refusée. Ton programme actif, s'il existe, n'a pas été modifié.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer ta décision."); }
    finally { setBusy(false); }
  }
  async function updateSession(sessionId: string, status: Exclude<SessionState["status"], "pending">, actualDurationMinutes?: number) {
    if (!data?.approved || busy) return;
    const programId = data.approved.id;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await request<{ sessionState: SessionState }>("/api/candidate/program/session-status", {
        method: "POST", body: JSON.stringify({ programId, sessionId, status, ...(actualDurationMinutes === undefined ? {} : { actualDurationMinutes }) })
      });
      setData(previous => previous?.approved?.id === programId ? {
        ...previous, sessionStates: previous.sessionStates.map(state => state.sessionId === sessionId ? result.sessionState : state)
      } : previous);
      setEditing(null); setNotice("État de la séance enregistré.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer la séance."); }
    finally { setBusy(false); }
  }
  function renderSession(session: ProgramSession, proposed: boolean) {
    const state = !proposed ? data?.sessionStates?.find(item => item.sessionId === session.id) : undefined;
    const editable = state?.status === "pending" || state?.status === "missed";
    return <li key={session.id} className="programSessionRow">
      <span><strong>{formatDate(session.date)}</strong> · {session.title}<small>{sessionTypeLabels[session.type] || session.type}</small>
        {session.type==="learning" && session.chapterId && <small><Link href={"/candidat/apprendre?chapter="+encodeURIComponent(session.chapterId)}>Voir la fiche du chapitre</Link></small>}
        {session.type==="oral-practice" && <small><Link href={oralPracticeHref(session.oralTopicId)}>Simulation guidée (auto-évaluation)</Link></small>}
        {session.type==="mock-exam" && <small><Link href={"/candidat/sujets-blancs"+((session.examPartId==="text-document-qcm"||session.examPartId==="maths-qcm"||session.examPartId==="spv-competencies-qcm")?"?part="+session.examPartId:"")}>Sujet blanc original (si publié)</Link> · <Link href={"/candidat/contenus-provisoires/sujets-blancs"+((session.examPartId==="text-document-qcm"||session.examPartId==="maths-qcm"||session.examPartId==="spv-competencies-qcm")?"?part="+session.examPartId:"")}>Sujet blanc provisoire</Link> · <Link href={"/candidat/annales"+(session.examPartId==="text-document-qcm"?"?part=reading":session.examPartId==="maths-qcm"?"?part=maths":session.examPartId==="spv-competencies-qcm"?"?part=spv":"")}>Ouvrir les annales officielles</Link></small>}
        {state && <small className={"programSessionStatus " + state.status}>{sessionStatusLabels[state.status]}{state.actualDurationMinutes ? " · " + state.actualDurationMinutes + " min réalisées" : ""}</small>}</span>
      <b>{session.durationMinutes} min</b>
      {editable && <div className="programSessionControls">
        {editing === session.id ? <form onSubmit={event => {
          event.preventDefault();
          const minutes = Number(duration);
          if (Number.isInteger(minutes) && minutes >= 1 && minutes <= 480) void updateSession(session.id, "completed", minutes);
        }}>
          <label>Durée réelle (min)<input type="number" min={1} max={480} step={1} required value={duration} onChange={event => setDuration(event.target.value)} disabled={busy} /></label>
          <button type="submit" className="primaryLink" disabled={busy}>Confirmer</button>
          <button type="button" className="secondaryLink" disabled={busy} onClick={() => setEditing(null)}>Annuler</button>
        </form> : <>
          <button type="button" className="secondaryLink" disabled={busy} onClick={() => { setEditing(session.id); setDuration(String(session.durationMinutes)); }}>Terminée</button>
          {state.status === "pending" && <button type="button" className="secondaryLink" disabled={busy} onClick={() => void updateSession(session.id, "missed")}>Manquée</button>}
          <button type="button" className="secondaryLink" disabled={busy} onClick={() => void updateSession(session.id, "skipped")}>Ignorer</button>
        </>}
      </div>}
    </li>;
  }
  function renderProgram(record: CandidateProgramRecord, proposed: boolean) {
    const program = record.program;
    const oralCount=program.weeks.reduce((sum,week)=>sum+week.sessions.filter(session=>session.type==="oral-practice").length,0);
    const missedOral=program.unscheduledOralPracticeWeeks?.length??0;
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
        </div>
        {!proposed && <p className="onboardingHint" role="status">{data?.sessionStates?.filter(state => state.status === "completed").length ?? 0} / {program.weeks.reduce((sum, week) => sum + week.sessions.length, 0)} séances terminées. Les séances manquées restent en place.</p>}
        <p className="diagnosticDisclaimer">{program.positioning?.basis === "mixed"
          ? "Tes disponibilités, ton auto-positionnement et le diagnostic objectif de cette préparation orientent les priorités. Le diagnostic reste indicatif et ne certifie pas la maîtrise des chapitres."
          : "Programme généré à partir de tes disponibilités et de ton auto-positionnement déclaratif. Un diagnostic objectif terminé et associé à ta préparation pourra orienter une nouvelle proposition. Ton programme actif ne sera jamais modifié sans ton accord."}</p>
        {program.weeklyAdaptation && <div className="candidateProgramWarnings">
          <h3>Adaptation hebdomadaire · version {program.weeklyAdaptation.sourcePlanVersion} → {record.planVersion}</h3>
          <p>Cette semaine : {program.weeklyAdaptation.beforeMinutes} → {program.weeklyAdaptation.afterMinutes} min réservées sur {program.weeklyAdaptation.budgetMinutes} min. Les séances réalisées, manquées et les autres séances conservées gardent leurs états. Les révisions remplacées restent dans l’historique.</p>
          <ul>{program.weeklyAdaptation.additions.map(item=><li key={item.sessionId}><strong>{formatDate(item.date)} : {item.title} ({item.minutes} min)</strong><p>{item.reason}</p>{item.replaces && <p><strong>Remplace :</strong> {item.replaces.title} ({item.replaces.minutes} min). {item.replaces.reason}</p>}</li>)}</ul>
          {proposed && <p>Si ton suivi ou tes résultats changent, l'adaptation doit être recalculée avant approbation.</p>}
        </div>}
        {(oralCount>0||missedOral>0)&&<p className="onboardingHint">{oralCount} simulation(s) orale(s) planifiée(s){missedOral>0?" · "+missedOral+" créneau(x) oral(aux) non disponible(s)":""}. Elles utilisent uniquement les créneaux libres après le travail écrit ; elles n’indiquent pas la date réelle de ton entretien. La validation des séances reste manuelle.</p>}
        {program.warnings.length > 0 && <div className="candidateProgramWarnings"><strong>Points de vigilance</strong><ul>{program.warnings.map((warning,index)=><li key={index}>{warning}</li>)}</ul></div>}
        {(program.unscheduledChapterIds.length > 0 || program.unscheduledReviewChapterIds.length > 0 || program.unscheduledMockExamWeeks.length > 0 || missedOral>0) && (
          <div className="candidateProgramWarnings"><strong>Éléments non planifiés</strong><p>{program.unscheduledChapterIds.length} chapitre(s), {program.unscheduledReviewChapterIds.length} révision(s), {program.unscheduledMockExamWeeks.length} examen(s) blanc(s), {missedOral} séance(s) orale(s).</p></div>
        )}
        <div className="candidateProgramWeeks">
          {program.weeks.map(week => (
            <details className="candidateProgramWeek" key={week.weekNumber}>
              <summary><span>Semaine {week.weekNumber} · {phaseLabels[week.phase] || week.phase}</span><strong>{week.plannedMinutes} min</strong><small>{formatDate(week.startDate)} – {formatDate(week.endDate)}</small></summary>
              {week.sessions.length ? <ul>{week.sessions.map(session => renderSession(session, proposed))}</ul> : <p className="onboardingHint">Aucune séance planifiée cette semaine.</p>}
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
      <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><Link className="backLink" href="/candidat">Mon espace candidat</Link></header>
      <section className="qcmIntro">
        <p className="eyebrow">ESPACE CANDIDAT · PLANIFICATION</p>
        <h1>Ton programme de préparation.</h1>
        <p>Une proposition construite à partir de ta voie, de tes disponibilités et de ton auto-positionnement. Tu gardes la décision finale.</p>
        <p>Les examens blancs planifiés peuvent être réalisés sur les <Link href="/candidat/annales">annales officielles</Link> (chronomètre personnel sans correction) ou les <Link href="/candidat/sujets-blancs">sujets blancs originaux publiés</Link> (correction pédagogique), ou les <Link href="/candidat/contenus-provisoires/sujets-blancs">sujets blancs provisoires (bêta non relue)</Link>. Les séries de 15 minutes sont distinctes. Aucun entraînement ne valide automatiquement les séances du planning. <Link href="/candidat/examens">Examens et entraînements</Link>. Pour l’entretien, <Link href="/candidat/oral">préparation orale guidée</Link>. Le <Link href="/candidat/physique">suivi physique facultatif</Link> reste indépendant du programme écrit.</p>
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
          {!data.proposed && data.approved && <section className="qcmCard candidateProgramGenerate" id="adaptation">
            <p className="eyebrow">BILAN ET ADAPTATION</p>
            <h2>Adapter cette semaine</h2>
            <p>Propose des révisions ciblées selon tes résultats QCM : dans les créneaux libres ou, à volume constant, à la place d’une révision future moins prioritaire. Les apprentissages, examens et séances déjà renseignées restent en place.</p>
            <button type="button" className="primaryLink" disabled={busy} onClick={()=>void generate(true)}>Préparer une adaptation</button>
          </section>}
          {!data.proposed && data.diagnosticCompleted && (
            <section className="qcmCard candidateProgramGenerate">
              <p className="eyebrow">{data.approved ? "ÉVOLUTION DU PROGRAMME" : "PROCHAINE ÉTAPE"}</p>
              <h2>{data.approved ? "Faire une nouvelle proposition" : "Générer ton premier programme"}</h2>
              <p>La génération est possible après un auto-positionnement complet. Une date cible est nécessaire pour construire les semaines jusqu'au concours. Nous proposons jusqu’à trois entraînements oraux de 20 minutes, toutes les deux semaines en fin de période, seulement si le travail écrit laisse un créneau libre.</p>
              <label htmlFor="candidate-program-date">Date cible de ce programme</label>
              <input id="candidate-program-date" type="date" value={targetDate} min={new Date().toISOString().slice(0,10)} onChange={event => setTargetDate(event.target.value)}  />
              <CompetitionDateNotice selected={targetDate} onSelect={setTargetDate} disabled={busy}/>
              {data.targetExamDate && <p className="onboardingHint">Tu peux modifier cette date avant chaque proposition. La date cible active change uniquement après approbation.</p>}
              <button className="primaryLink" type="button" disabled={busy || !targetDate} onClick={() => void generate()}>{busy ? "Génération…" : "Générer une proposition"}</button>
            </section>
          )}
          <p className="diagnosticDisclaimer">L'approbation enregistre la version du programme et son historique. Tu peux renseigner tes séances de façon manuelle ; aucune séance n’est marquée comme réalisée ou déplacée automatiquement.</p>
          <div className="heroActions"><Link className="secondaryLink" href="/candidat/qcm">Retour aux QCM</Link><Link className="secondaryLink" href="/candidat/diagnostic">Mon auto-positionnement</Link></div>
        </>
      )}
    </main>
  );
}
