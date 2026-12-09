import Link from "next/link";

export default function HomePage() {
  return (
    <main className="shell">
      <nav className="topbar"><span className="brand">CAPORAL<span>SPP</span></span><div className="heroActions"><span className="topNote">PRÉPARATION AU CONCOURS</span><Link className="secondaryLink" href="/connexion">Connexion candidat</Link></div></nav>
      <section className="hero">
        <p className="eyebrow">LE COACH INTELLIGENT DU CONCOURS</p>
        <h1>Prépare ton concours.<br /><span>Construis ta réussite.</span></h1>
        <p className="intro">
          Un programme personnalisé, des entraînements ciblés et une progression
          lisible pour préparer le concours externe de caporal sapeur-pompier professionnel.
        </p>
        <div className="heroActions">
          <Link className="primaryLink" href="/demo/candidat">Découvrir l’espace candidat <span>↗</span></Link>
          <Link className="secondaryLink" href="/demo/admin">Explorer l’espace administration <span>↗</span></Link>\n          <Link className="secondaryLink" href="/candidat/qcm">Accéder aux QCM <span>↗</span></Link>
        </div>
        <p className="demoNotice">Deux visites guidées en lecture seule · Données entièrement fictives</p>
      </section>
      <section className="panel">
        <div className="sectionHeading"><div><p className="panelLabel">DEUX PARCOURS</p><h2>Une préparation adaptée à ta voie</h2></div></div>
        <div className="trackGrid">
          <article><span className="trackNumber">01 / CLASSIQUE</span><h3>Voie classique</h3><p>Compréhension de texte et mathématiques, avec des examens blancs dédiés.</p></article>
          <article><span className="trackNumber">02 / SPV</span><h3>Voie réservée aux SPV</h3><p>Compréhension de texte et connaissances liées à l’activité de sapeur-pompier volontaire.</p></article>
        </div>
      </section>
      <section className="valueGrid">
        <article><span>01</span><h3>Apprendre</h3><p>Des cours organisés par objectifs et compétences.</p></article>
        <article><span>02</span><h3>S’entraîner</h3><p>Des QCM ciblés et des examens blancs chronométrés.</p></article>
        <article><span>03</span><h3>Progresser</h3><p>Un suivi de la maîtrise et des révisions espacées.</p></article>
        <article><span>04</span><h3>Planifier</h3><p>Un programme évolutif soumis à ta validation.</p></article>
      </section>
      <footer><span>CAPORAL SPP</span><span>Une préparation exigeante, progressive et explicable.</span></footer>
    </main>
  );
}
