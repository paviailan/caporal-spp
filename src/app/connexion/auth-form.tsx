"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/auth/auth-client";

type AuthMode = "sign-in" | "sign-up";

export function AuthForm({ initialMode = "sign-in" }: { initialMode?: AuthMode }) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = mode === "sign-in"
        ? await authClient.signIn.email({ email: email.trim(), password })
        : await authClient.signUp.email({ name: name.trim(), email: email.trim(), password });
      if (result.error) {
        setError(result.error.message || "Impossible de valider ces informations.");
        return;
      }
      router.push("/candidat/onboarding");
      router.refresh();
    } catch {
      setError("Le service de connexion est momentanément indisponible. Réessaie.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="authShell">
      <header className="authTop"><a className="brand" href="/">CAPORAL<span>SPP</span></a><a className="backLink" href="/">← Accueil</a></header>
      <section className="authPanel">
        <p className="eyebrow">ESPACE CANDIDAT</p>
        <h1>{mode === "sign-in" ? "Content de te revoir." : "Crée ton espace."}</h1>
        <p className="authIntro">{mode === "sign-in"
          ? "Connecte-toi pour retrouver tes entraînements et ta progression."
          : "Crée ton compte candidat pour retrouver tes séances et tes résultats."}</p>
        <div className="authTabs" role="tablist" aria-label="Mode de connexion">
          <button type="button" role="tab" aria-selected={mode === "sign-in"} className={mode === "sign-in" ? "active" : ""} onClick={() => { setMode("sign-in"); setError(""); }}>Connexion</button>
          <button type="button" role="tab" aria-selected={mode === "sign-up"} className={mode === "sign-up" ? "active" : ""} onClick={() => { setMode("sign-up"); setError(""); }}>Créer un compte</button>
        </div>
        <form className="authForm" onSubmit={submit}>
          {mode === "sign-up" && (
            <label>Nom affiché
              <input value={name} onChange={event => setName(event.target.value)} autoComplete="name" required maxLength={100} />
            </label>
          )}
          <label>Adresse e-mail
            <input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" required maxLength={254} />
          </label>
          <label>Mot de passe
            <input type="password" value={password} onChange={event => setPassword(event.target.value)} autoComplete={mode === "sign-in" ? "current-password" : "new-password"} required minLength={8} maxLength={128} />
          </label>
          {error && <p className="authError" role="alert">{error}</p>}
          <button className="primaryLink authSubmit" type="submit" disabled={busy}>
            {busy ? "Patiente…" : mode === "sign-in" ? "Me connecter" : "Créer mon compte"}
          </button>
        </form>
        <p className="authFinePrint">Les comptes créés depuis cette page reçoivent uniquement les droits candidat. Les rôles éditoriaux ne sont jamais attribués depuis le navigateur.</p>
      </section>
    </main>
  );
}
