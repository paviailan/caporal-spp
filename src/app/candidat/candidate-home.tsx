"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/auth/auth-client";
import type { CandidatePreparation, CandidateProfile } from "@/planning/candidate-account";
import type { CandidateProgramRecord, CandidateProgramSessionState } from "@/planning/candidate-program-service";
import type { LearningProgress } from "@/planning/learning-progress";
import type { buildCandidateWeeklyReview } from "@/planning/candidate-weekly-review";
import { getTrackPedagogicalCatalog } from "@/planning/catalog";
import { oralPracticeHref } from "@/planning/oral-practice";

type Account = { profile: CandidateProfile | null; activePreparation: CandidatePreparation | null };
type Program = { approved: CandidateProgramRecord | null; proposed: CandidateProgramRecord | null; diagnosticCompleted: boolean; sessionStates: CandidateProgramSessionState[] };
async function load<T>(url: string): Promise<T> {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store" });
  if (response.status === 401) throw new Error("session-expired");
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message || "Service momentanément indisponible.");
  return payload.data;
}
function localDate() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
}
export function CandidateHome() {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [program, setProgram] = useState<Program | null>(null);
  const [progress, setProgress] = useState<LearningProgress | null>(null);
  const [weeklyReview, setWeeklyReview] = useState<ReturnType<typeof buildCandidateWeeklyReview> | null>(null);
  const [weeklyReviewUnavailable, setWeeklyReviewUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    async function run() {
      try {
        const profile = await load<Account>("/api/candidate/onboarding");
        if (!active) return;
        if (!profile.activePreparation) { router.replace("/candidat/onboarding"); return; }
        setAccount(profile);
        const [plan, stats, review] = await Promise.allSettled([
          load<Program>("/api/candidate/program"),
          load<LearningProgress>("/api/candidate/progress?track=" + profile.activePreparation.track),
          load<ReturnType<typeof buildCandidateWeeklyReview> | null>("/api/candidate/program/weekly-review")
        ]);
        if (!active) return;
        if (plan.status === "rejected" && plan.reason?.message === "session-expired" || stats.status === "rejected" && stats.reason?.message === "session-expired") {
          router.replace("/connexion"); return;
        }
        if (plan.status === "fulfilled") setProgram(plan.value);
        if (stats.status === "fulfilled") setProgress(stats.value);
        if (review.status === "fulfilled") setWeeklyReview(review.value);
        else setWeeklyReviewUnavailable(true);
        setErrors([...(plan.status === "rejected" ? ["Programme indisponible."] : []), ...(stats.status === "rejected" ? ["Progression QCM indisponible."] : [])]);
      } catch (reason) {
        if (!active) return;
        if (reason instanceof Error && reason.message === "session-expired") router.replace("/connexion");
        else setErrors(["Impossible de charger ton espace."]);
      } finally { if (active) setLoading(false); }
    }
    void run();
    return () => { active = false; };
  }, [router]);
  const preparation = account?.activePreparation;
  const activeTargetDate = program?.approved?.targetExamDate ?? preparation?.targetExamDate;
  const today = localDate();
  const states = program?.sessionStates ?? [];
  const oralTopicsBySession=new Map(program?.approved?.program.weeks.flatMap(week=>week.sessions.filter(session=>session.type==="oral-practice").map(session=>[session.id,session.oralTopicId] as const))??[]);
  const todays = states.filter(state => state.scheduledDate === today);
  const upcoming = states.filter(state => state.scheduledDate > today && state.status === "pending").sort((a,b) => a.scheduledDate.localeCompare(b.scheduledDate)).slice(0,3);
  const chapterNames = new Map(preparation ? getTrackPedagogicalCatalog(preparation.track).domains.flatMap(domain => domain.chapters.map(chapter => [chapter.id, chapter.title] as const)) : []);
  const reviews = progress?.chapterAssessments.filter(chapter => chapter.isDue && chapter.validAttemptCount > 0).sort((a,b) => b.priorityScore - a.priorityScore).slice(0,3) ?? [];
  const [signingOut, setSigningOut] = useState(false);
  async function signOut() {
    setSigningOut(true);
    try { const result = await authClient.signOut(); if (result.error) throw new Error(); router.replace("/connexion"); }
    catch { setErrors(previous => [...previous, "Impossible de te déconnecter. Réessaie."]); setSigningOut(false); }
  }
  return <main className="qcmShell candidateHome">
    <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><button className="secondaryLink" onClick={() => void signOut()} disabled={signingOut}>Déconnexion</button></header>
    <section className="qcmIntro">
      <p className="eyebrow">MON ESPACE CANDIDAT</p>
      <h1>Bonjour{account?.profile?.displayName ? " " + account.profile.displayName : ""}.</h1>
      {preparation && <p>{preparation.track === "external-classic" ? "Concours externe classique" : "Concours externe réservé aux SPV"}{activeTargetDate ? " · Date cible : " + new Date(activeTargetDate + "T12:00:00").toLocaleDateString("fr-FR") : ""}</p>}
    </section>
    {loading && <p role="status">Chargement de ta préparation…</p>}
    {errors.length > 0 && <div role="alert" className="authError">{errors.join(" ")} <button className="secondaryLink" onClick={() => window.location.reload()}>Réessayer</button></div>}
    {!loading && preparation && <>
      {program && <section className="qcmCard">
        <h2>Ma journée</h2>
        {!program.diagnosticCompleted ? <><p>Complète ton auto-positionnement pour préparer ton premier programme.</p><Link className="primaryLink" href="/candidat/diagnostic">Me positionner</Link></> :
          program.proposed ? <><p>Une proposition attend ta validation. Elle ne modifie pas encore ton programme actif.</p><Link className="primaryLink" href="/candidat/programme">Consulter la proposition</Link></> :
            !program.approved ? <><p>Tu peux maintenant créer ton programme de révision.</p><Link className="primaryLink" href="/candidat/programme">Générer mon programme</Link></> : null}
        {program.approved && <>
          <ul className="homeSessions">{todays.map(state => <li key={state.sessionId}><span>{state.title}{state.sessionType === "oral-practice" && <small><Link href={oralPracticeHref(oralTopicsBySession.get(state.sessionId))}>Préparer mon oral</Link></small>}{state.sessionType === "mock-exam" && <small><Link href="/candidat/contenus-provisoires/sujets-blancs">Sujet blanc provisoire</Link> · <Link href="/candidat/annales">Annales officielles</Link></small>}</span><small>{state.durationMinutes} min · {state.status === "completed" ? "Terminée" : state.status === "missed" ? "Manquée" : state.status === "skipped" ? "Ignorée" : "À faire"}</small></li>)}</ul>
          {!todays.length && <p>Aucune séance prévue aujourd'hui.</p>}
          {upcoming.length > 0 && <><h3>Prochaines séances</h3><ul className="homeSessions">{upcoming.map(state => <li key={state.sessionId}><span>{state.title}{state.sessionType === "oral-practice" && <small><Link href={oralPracticeHref(oralTopicsBySession.get(state.sessionId))}>Préparer mon oral</Link></small>}{state.sessionType === "mock-exam" && <small><Link href="/candidat/contenus-provisoires/sujets-blancs">Sujet blanc provisoire</Link> · <Link href="/candidat/annales">Annales officielles</Link></small>}</span><small>{new Date(state.scheduledDate + "T12:00:00").toLocaleDateString("fr-FR")} · {state.durationMinutes} min</small></li>)}</ul></>}
          <Link className="secondaryLink" href="/candidat/programme">Gérer mes séances</Link>
        </>}
      </section>}
      {progress && <section className="qcmCard">
        <h2>Mes résultats QCM</h2>
        <div className="candidateProgramStats">
          <div><strong>{progress.totalAttempts}</strong><span>réponses</span></div>
          <div><strong>{progress.totalAttempts ? progress.accuracyPercent + "%" : "—"}</strong><span>réussite</span></div>
          <div><strong>{progress.chapterAssessments.filter(c => c.isDue && c.validAttemptCount > 0).length}</strong><span>chapitres à revoir</span></div>
        </div>
        {reviews.length > 0 && <><h3>Priorités de révision</h3><ul className="homeSessions">{reviews.map(chapter => <li key={chapter.chapterId}><Link href={`/candidat/qcm?chapter=${encodeURIComponent(chapter.chapterId)}`}>{chapterNames.get(chapter.chapterId) ?? chapter.chapterId} →</Link></li>)}</ul></>}
        <Link className="primaryLink" href="/candidat/qcm">M'entraîner</Link>
      </section>}
      {weeklyReviewUnavailable && <section className="qcmCard"><h2>Bilan hebdomadaire</h2><p>Le suivi du programme est incomplet. Les suggestions ne sont pas calculées.</p></section>}
      {weeklyReview && <section className="qcmCard">
        <h2>Bilan hebdomadaire</h2>
        <p>Du {new Date(weeklyReview.previousStart+"T12:00:00").toLocaleDateString("fr-FR")} au {new Date(weeklyReview.previousEnd+"T12:00:00").toLocaleDateString("fr-FR")} · programme actif, états actuels.</p>
        <div className="candidateProgramStats">
          <div><strong>{weeklyReview.completedSessions}/{weeklyReview.plannedSessions}</strong><span>séances terminées</span></div>
          <div><strong>{weeklyReview.actualMinutes} min</strong><span>travail déclaré</span></div>
          <div><strong>{weeklyReview.accuracy === null ? "—" : weeklyReview.accuracy+"%"}</strong><span>{weeklyReview.validAnswers} réponses QCM valides</span></div>
        </div>
        <p>{weeklyReview.missedSessions} manquée(s) · {weeklyReview.skippedSessions} ignorée(s) · {weeklyReview.unreportedSessions} non renseignée(s).{weeklyReview.completedWithoutDuration > 0 && ` ${weeklyReview.completedWithoutDuration} séance(s) terminée(s) sans durée déclarée.`}</p>
        <h3>Propositions pour cette semaine</h3>
        <p>{weeklyReview.currentReservedMinutes} min déjà réservées sur {weeklyReview.weeklyBudget} min de disponibilité cible.</p>
        {weeklyReview.suggestions.length > 0 ? <ul className="weeklySuggestions">{weeklyReview.suggestions.map(item=><li key={item.chapterId}>
          <strong>{item.title} · {item.minutes} min</strong>
          <small>{new Date(item.date+"T12:00:00").toLocaleDateString("fr-FR")} · {item.accuracyPercent}% sur {item.validAttempts} réponses · confiance {item.confidence==="low"?"faible":item.confidence==="medium"?"moyenne":"élevée"}</small>
          <p>{item.reason}</p>{item.replaces && <p>À la place de : {item.replaces.title} ({item.replaces.minutes} min, volume inchangé).</p>}<Link className="secondaryLink" href={`/candidat/qcm?chapter=${encodeURIComponent(item.chapterId)}`}>Travailler ce chapitre</Link>
        </li>)}</ul> : <p>Aucune adaptation sûre proposée : pas de besoin mesuré non planifié, de créneau libre ou de révision moins prioritaire remplaçable.</p>}
        <small>Suggestions indicatives : aucune séance n'est ajoutée, déplacée ou supprimée automatiquement. Le planning actif reste inchangé.</small>
        {!program?.proposed && <p><Link className="primaryLink" href="/candidat/programme#adaptation">Préparer une adaptation à valider</Link></p>}
      </section>}
      <nav className="qcmCard candidateHomeNav" aria-label="Modules de préparation">
        <Link href="/candidat/programme">Mon programme <span>→</span></Link>
        <Link href="/candidat/qcm">Mes QCM <span>→</span></Link>
        <Link href="/candidat/apprendre">Mes fiches de cours <span>→</span></Link>
        <Link href="/candidat/signalements">Mes signalements <span>→</span></Link>
        <Link href="/candidat/contenus-provisoires">Contenus provisoires (bêta) <span>→</span></Link>
        <Link href="/candidat/examens">Examens et séries <span>→</span></Link>
        <Link href="/candidat/contenus-provisoires/sujets-blancs">Sujets blancs provisoires <span>→</span></Link>
        <Link href="/candidat/sujets-blancs">Sujets blancs validés <span>→</span></Link>
        <Link href="/candidat/oral">Préparation orale <span>→</span></Link>
        <Link href="/candidat/physique">Préparation physique {preparation.physicalPreparationEnabled ? "" : "(facultative)"} <span>→</span></Link>
        <Link href="/candidat/diagnostic">Mon auto-positionnement <span>→</span></Link>
        <Link href="/candidat/diagnostic/assessment">Diagnostic de connaissances <span>→</span></Link>
      </nav>
    </>}
  </main>;
}
