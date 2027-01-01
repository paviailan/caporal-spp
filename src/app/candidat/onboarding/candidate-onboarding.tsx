"use client";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CompetitionDateNotice } from "../components/competition-date-notice";

const DAYS = [
  { weekday: 1, label: "Lundi" }, { weekday: 2, label: "Mardi" },
  { weekday: 3, label: "Mercredi" }, { weekday: 4, label: "Jeudi" },
  { weekday: 5, label: "Vendredi" }, { weekday: 6, label: "Samedi" },
  { weekday: 0, label: "Dimanche" }
];

export function CandidateOnboarding() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [track, setTrack] = useState<"external-classic" | "external-spv">("external-classic");
  const [examDate, setExamDate] = useState("");
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 3, 6]);
  const [minutesPerDay, setMinutesPerDay] = useState(60);
  const [weeklyTarget, setWeeklyTarget] = useState(120);
  const [physical, setPhysical] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const totalAvailability = useMemo(() => selectedDays.length * minutesPerDay, [selectedDays, minutesPerDay]);

  useEffect(() => {
    let alive = true;
    fetch("/api/candidate/onboarding", { credentials: "include" })
      .then(async response => {
        const payload = await response.json();
        if (!alive) return;
        if (response.status === 401) { router.replace("/connexion"); return; }
        if (!response.ok) throw new Error(payload?.error?.message || "Impossible de charger votre espace.");
        if (payload.data.activePreparation) { router.replace("/candidat"); return; }
        if (payload.data.profile?.displayName) setDisplayName(payload.data.profile.displayName);
      })
      .catch(reason => { if (alive) setError(reason instanceof Error ? reason.message : "Erreur de chargement."); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [router]);

  useEffect(() => {
    if (totalAvailability >= 20 && weeklyTarget > totalAvailability) {
      setWeeklyTarget(Math.max(20, Math.floor(totalAvailability / 30) * 30));
    }
  }, [totalAvailability, weeklyTarget]);

  function toggleDay(day: number) {
    setSelectedDays(current => current.includes(day) ? current.filter(value => value !== day) : [...current, day]);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/candidate/onboarding", {
        method: "POST", credentials: "include", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          displayName, track, ...(examDate ? { targetExamDate: examDate } : {}),
          weeklyAvailability: selectedDays.map(weekday => ({ weekday, minutes: minutesPerDay })),
          weeklyTargetMinutes: weeklyTarget, physicalPreparationEnabled: physical
        })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message || "Impossible d'enregistrer votre préparation.");
      router.replace("/candidat");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Une erreur est survenue.");
    } finally { setBusy(false); }
  }

  return (
    <main className="authShell">
      <header className="authTop"><a className="brand" href="/">CAPORAL<span>SPP</span></a><a className="backLink" href="/">Retour à l’accueil</a></header>
      <section className="authPanel onboardingPanel">
        <p className="eyebrow">TON ESPACE CANDIDAT · CONFIGURATION INITIALE</p>
        <h1>Construisons ta préparation.</h1>
        <p className="authIntro">Quelques informations pour organiser ton parcours. Tu pourras ajuster tes disponibilités ensuite.</p>
        {loading ? <p className="authIntro">Chargement de ton espace…</p> : (
          <form className="authForm" onSubmit={submit}>
            <label>Nom affiché
              <input value={displayName} onChange={event => setDisplayName(event.target.value)} required maxLength={80} autoComplete="name" />
            </label>
            <fieldset className="onboardingFieldset">
              <legend>Quel concours prépares-tu ?</legend>
              <label className="onboardingChoice"><input type="radio" name="track" checked={track === "external-classic"} onChange={() => setTrack("external-classic")} /> Voie externe classique</label>
              <label className="onboardingChoice"><input type="radio" name="track" checked={track === "external-spv"} onChange={() => setTrack("external-spv")} /> Voie externe réservée aux SPV</label>
            </fieldset>
            <label>Date prévisionnelle du concours (facultatif)
              <input type="date" value={examDate} min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)} onChange={event => setExamDate(event.target.value)} />
            </label>
            <CompetitionDateNotice selected={examDate} onSelect={setExamDate} disabled={busy}/>
            <fieldset className="onboardingFieldset">
              <legend>Quels jours peux-tu travailler ?</legend>
              <div className="onboardingDays">
                {DAYS.map(day => <label className="onboardingChoice" key={day.weekday}>
                  <input type="checkbox" checked={selectedDays.includes(day.weekday)} onChange={() => toggleDay(day.weekday)} /> {day.label}
                </label>)}
              </div>
            </fieldset>
            <label>Temps disponible par jour sélectionné
              <select value={minutesPerDay} onChange={event => setMinutesPerDay(Number(event.target.value))}>
                <option value={30}>30 minutes</option><option value={45}>45 minutes</option>
                <option value={60}>1 heure</option><option value={90}>1 h 30</option><option value={120}>2 heures</option>
              </select>
            </label>
            <label>Objectif de travail hebdomadaire
              <select value={weeklyTarget} onChange={event => setWeeklyTarget(Number(event.target.value))}>
                {[30, 60, 90, 120, 150, 180, 210, 240, 300, 360].filter(value => value <= totalAvailability).map(value =>
                  <option value={value} key={value}>{value >= 60 ? (value / 60) + " h" : value + " min"} / semaine</option>
                )}
              </select>
              <span className="onboardingHint">Disponibilité déclarée : {totalAvailability} minutes par semaine.</span>
            </label>
            <label className="onboardingChoice"><input type="checkbox" checked={physical} onChange={event => setPhysical(event.target.checked)} /> Je souhaite activer le suivi physique facultatif (indépendant du planning de révision).</label>
            {error && <p className="authError" role="alert">{error}</p>}
            <button className="primaryLink authSubmit" type="submit" disabled={busy || loading || selectedDays.length === 0 || weeklyTarget > totalAvailability}>
              {busy ? "Enregistrement…" : "Enregistrer ma préparation"}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
