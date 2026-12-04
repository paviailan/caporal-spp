import Link from "next/link";
import type { ReactNode } from "react";

export function DemoShell({ kind, title, description, children }: {
  kind: "CANDIDAT" | "ADMINISTRATION";
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="demoShell">
      <header className="demoHeader">
        <Link href="/" className="brand">CAPORAL<span>SPP</span></Link>
        <Link href="/" className="backLink">← Retour à l’accueil</Link>
        <span className="demoPill">DÉMONSTRATION · LECTURE SEULE</span>
      </header>
      <section className="demoHero">
        <div><p className="eyebrow">ESPACE {kind}</p><h1>{title}</h1><p>{description}</p></div>
      </section>
      {children}
      <p className="demoFootnote"><strong>Mode démonstration :</strong> les informations visibles sont fictives. Les zones de contenu sont volontairement floutées. Aucun compte réel, aucune donnée personnelle et aucune action d’administration ne sont accessibles depuis cet aperçu.</p>
    </main>
  );
}

export function BlurredPanel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="demoCard wide"><h2>{title}</h2><div className="blurStage"><div className="fakeContent">{children}</div><div className="blurOverlay"><strong>Contenu réservé aux membres</strong><span>Aperçu volontairement masqué</span></div></div></section>;
}
