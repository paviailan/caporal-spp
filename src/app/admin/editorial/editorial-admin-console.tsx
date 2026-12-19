"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { authClient } from "@/auth/auth-client";

type ReportStatus = "open" | "in-review" | "resolved";
type Report = {
  id: string;
  questionId: string;
  questionVersion: number;
  questionPromptSnapshot: string;
  category: string;
  description: string;
  suggestedAnswer?: string;
  status: ReportStatus;
  submittedAt: string;
  decision?: string;
  adminComment?: string;
};
type QueuePage = { items: Report[]; total: number; limit: number; offset: number };

const statusLabels: Record<ReportStatus, string> = {
  open: "À traiter",
  "in-review": "En cours",
  resolved: "Résolu"
};
const categoryLabels: Record<string, string> = {
  "incorrect-answer": "Corrigé incorrect",
  "ambiguous-wording": "Énoncé ambigu",
  "multiple-valid-answers": "Plusieurs réponses possibles",
  "outdated-reference": "Référence obsolète",
  "incorrect-explanation": "Explication incorrecte",
  "calculation-error": "Erreur de calcul",
  other: "Autre"
};

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: "same-origin",
    headers: { "content-type": "application/json", ...init?.headers }
  });
  const payload = await response.json().catch(() => null) as
    | { data?: T; error?: { message?: string } }
    | null;
  if (!response.ok) {
    if (response.status === 401) throw new Error("Session expirée. Reconnectez-vous.");
    if (response.status === 403) throw new Error("Votre compte ne dispose pas des droits éditoriaux nécessaires.");
    throw new Error(payload?.error?.message || "Impossible de charger les données.");
  }
  return payload?.data as T;
}

function dateLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" }).format(date);
}

export function EditorialAdminConsole() {
  const { data: session, isPending } = authClient.useSession();
  const [status, setStatus] = useState<ReportStatus>("open");
  const [page, setPage] = useState(0);
  const [queue, setQueue] = useState<QueuePage | null>(null);
  const [loading, setLoading] = useState(false);
  const [actingId, setActingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api<QueuePage>(
        `/api/admin/question-reports?status=${status}&limit=20&offset=${page * 20}`,
        { method: "GET" }
      );
      setQueue(result);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Erreur de chargement.");
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => {
    if (session) void loadQueue();
  }, [session, loadQueue]);

  const pageCount = useMemo(() => Math.max(1, Math.ceil((queue?.total ?? 0) / 20)), [queue?.total]);

  async function moveIntoReview(reportId: string) {
    setActingId(reportId);
    setError("");
    setNotice("");
    try {
      await api(`/api/admin/question-reports/${encodeURIComponent(reportId)}/review`, { method: "POST" });
      setNotice("Signalement passé en cours d’examen.");
      await loadQueue();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Action impossible.");
    } finally {
      setActingId("");
    }
  }

  if (isPending) return <main className="min-h-screen p-8 text-slate-600">Vérification de la session…</main>;
  if (!session) return (
    <main className="min-h-screen bg-slate-50 px-5 py-16">
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-orange-600">Administration éditoriale</p>
        <h1 className="mt-3 text-2xl font-bold text-slate-950">Connexion requise</h1>
        <p className="mt-2 text-slate-600">Connectez-vous avec un compte éditeur, expert-validateur ou administrateur. Les droits sont contrôlés côté serveur.</p>
        <Link className="mt-6 inline-flex rounded-lg bg-slate-950 px-4 py-2.5 font-semibold text-white" href="/connexion">Se connecter</Link>
      </section>
    </main>
  );

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Link href="/" className="text-sm font-semibold text-slate-500 hover:text-slate-900">← Accueil</Link>
            <p className="mt-5 text-xs font-bold uppercase tracking-[0.18em] text-orange-600">Caporal SPP · Équipe pédagogique</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">Qualité des QCM</h1>
            <p className="mt-2 max-w-2xl text-slate-600">Consultez les signalements transmis par les candidats et suivez leur traitement. Une suggestion de candidat ne modifie jamais le corrigé officiel.</p>
          </div>
          <button onClick={() => void loadQueue()} disabled={loading} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold shadow-sm disabled:opacity-50">
            {loading ? "Actualisation…" : "Actualiser"}
          </button>
        </header>

        <section className="mt-8 grid gap-3 sm:grid-cols-3">
          {(["open", "in-review", "resolved"] as const).map(item => (
            <button key={item} onClick={() => { setStatus(item); setPage(0); }} className={`rounded-xl border p-4 text-left transition ${status === item ? "border-orange-500 bg-orange-50 ring-1 ring-orange-200" : "border-slate-200 bg-white hover:border-slate-300"}`}>
              <span className="text-sm font-medium text-slate-600">{statusLabels[item]}</span>
              <span className="mt-1 block text-2xl font-bold">{status === item ? (queue?.total ?? "—") : "Voir"}</span>
            </button>
          ))}
        </section>

        {error && <div role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
        {notice && <div role="status" className="mt-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</div>}

        <section className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="font-bold">{statusLabels[status]}</h2>
              <p className="text-sm text-slate-500">{queue?.total ?? 0} signalement(s)</p>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">20 par page</span>
          </div>

          {loading && !queue ? <p className="p-8 text-center text-slate-500">Chargement de la file…</p> : null}
          {!loading && queue?.items.length === 0 && <p className="p-10 text-center text-slate-500">Aucun signalement dans cette catégorie.</p>}
          <div className="divide-y divide-slate-100">
            {queue?.items.map(report => (
              <article key={report.id} className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-orange-50 px-2.5 py-1 text-xs font-semibold text-orange-800">{categoryLabels[report.category] || report.category}</span>
                      <span className="text-xs text-slate-500">Version {report.questionVersion} · {dateLabel(report.submittedAt)}</span>
                    </div>
                    <h3 className="mt-3 font-semibold leading-relaxed">{report.questionPromptSnapshot}</h3>
                    <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{report.description}</p>
                    {report.suggestedAnswer && (
                      <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                        <strong>Suggestion du candidat (non officielle) :</strong> {report.suggestedAnswer}
                      </div>
                    )}
                    <p className="mt-3 break-all text-xs text-slate-400">Question : {report.questionId}</p>
                  </div>
                  {status === "open" && (
                    <button onClick={() => void moveIntoReview(report.id)} disabled={actingId === report.id} className="shrink-0 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                      {actingId === report.id ? "Traitement…" : "Prendre en charge"}
                    </button>
                  )}
                </div>
                {report.decision && <p className="mt-3 text-sm text-slate-600">Décision : {report.decision}{report.adminComment ? ` · ${report.adminComment}` : ""}</p>}
              </article>
            ))}
          </div>

          <footer className="flex items-center justify-between border-t border-slate-200 px-5 py-4">
            <span className="text-sm text-slate-500">Page {page + 1} / {pageCount}</span>
            <div className="flex gap-2">
              <button onClick={() => setPage(value => Math.max(0, value - 1))} disabled={page === 0 || loading} className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-40">Précédent</button>
              <button onClick={() => setPage(value => Math.min(pageCount - 1, value + 1))} disabled={page + 1 >= pageCount || loading} className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-40">Suivant</button>
            </div>
          </footer>
        </section>
        <p className="mt-5 text-xs leading-relaxed text-slate-500">La file et les actions sont protégées par les contrôles d’accès du serveur. L’affichage des boutons ne constitue pas une autorisation. La validation et la publication des questions restent soumises à leurs propres contrôles de rôle et de version.</p>
      </div>
    </main>
  );
}
