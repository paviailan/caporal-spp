"use client";

import { useState, type FormEvent } from "react";

const categories = [
  ["incorrect-answer", "Réponse ou corrigé incorrect"],
  ["ambiguous-wording", "Énoncé ambigu"],
  ["multiple-valid-answers", "Plusieurs réponses possibles"],
  ["outdated-reference", "Référence obsolète"],
  ["incorrect-explanation", "Explication incorrecte"],
  ["calculation-error", "Erreur de calcul"],
  ["other", "Autre problème"]
] as const;

export function QuestionReportDemo() {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<(typeof categories)[number][0]>("incorrect-answer");
  const [description, setDescription] = useState("");
  const [suggestedAnswer, setSuggestedAnswer] = useState("");
  const [submitted, setSubmitted] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (description.trim().length === 0) return;
    // Démonstration uniquement : aucune donnée n'est envoyée ni enregistrée.
    setSubmitted(true);
  }

  return (
    <section className="demoCard full reportDemo">
      <div className="reportDemoHeader">
        <div><p className="eyebrow">EXEMPLE INTERACTIF</p><h2>Un problème sur une question ?</h2></div>
        <span className="demoPill">QCM fictif</span>
      </div>
      <div className="reportQuestion">
        <span className="reportTag">MATHÉMATIQUES · EXEMPLE</span>
        <p className="reportPrompt">Combien font 2 + 2 ?</p>
        <div className="reportChoices"><span>A · 3</span><span>B · 4</span><span>C · 5</span><span>D · 6</span></div>
      </div>
      {!open && !submitted && <button className="reportOpenButton" type="button" onClick={() => setOpen(true)}>⚑ Signaler une erreur sur cette question</button>}
      {open && !submitted && (
        <form className="reportForm" onSubmit={submit}>
          <label htmlFor="report-category">Nature du problème</label>
          <select id="report-category" value={category} onChange={(event) => setCategory(event.target.value as typeof category)}>
            {categories.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
          <label htmlFor="report-description">Explique ce qui te semble incorrect <span>(obligatoire)</span></label>
          <textarea id="report-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} required placeholder="Décris précisément le problème rencontré…" rows={4}/>
          <label htmlFor="report-answer">Ta réponse ou proposition (facultatif)</label>
          <textarea id="report-answer" value={suggestedAnswer} onChange={(event) => setSuggestedAnswer(event.target.value)} maxLength={1000} placeholder="Tu peux proposer la réponse qui te paraît juste…" rows={2}/>
          <p className="reportPrivacy">Ta proposition sera transmise comme un avis. Elle ne modifiera jamais automatiquement le corrigé officiel.</p>
          <div className="reportActions"><button type="button" className="reportCancel" onClick={() => setOpen(false)}>Annuler</button><button type="submit" className="reportSubmit" disabled={!description.trim()}>Envoyer le signalement</button></div>
        </form>
      )}
      {submitted && (
        <div className="reportSuccess" role="status">
          <strong>Merci pour ton retour !</strong>
          <p>Dans l’application finale, ton signalement sera transmis à l’équipe pédagogique avec la version exacte de la question. Ici, rien n’a été envoyé : ceci est une simulation.</p>
          <button type="button" className="reportCancel" onClick={() => { setSubmitted(false); setOpen(false); setDescription(""); setSuggestedAnswer(""); }}>Revoir l’exemple</button>
        </div>
      )}
    </section>
  );
}
