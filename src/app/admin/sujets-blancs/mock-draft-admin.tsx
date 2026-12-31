"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import type {FullMockDraft,FullMockPartId} from "@/planning/full-mock-subject";

export function MockDraftAdmin(){
 const [drafts,setDrafts]=useState<FullMockDraft[]|null>(null);
 const [selected,setSelected]=useState(""),[part,setPart]=useState<FullMockPartId>("text-document-qcm");
 const [showCorrections,setShowCorrections]=useState(false),[error,setError]=useState(""),[retry,setRetry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setDrafts(null);setSelected("");setError("");setShowCorrections(false);
  void (async()=>{
   try{
    const r=await fetch("/api/admin/mock-subjects",{cache:"no-store",credentials:"same-origin",signal:controller.signal});
    const p=await r.json();if(!r.ok)throw new Error(p.error?.message??"Sujets indisponibles.");
    if(controller.signal.aborted)return;
    const items=p.data.drafts as FullMockDraft[];
    setDrafts(items);setSelected(items[0]?items[0].id+":"+items[0].version:"");
   } catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Sujets indisponibles.")}
  })();
  return ()=>controller.abort();
 },[retry]);
 const draft=drafts?.find(d=>d.id+":"+d.version===selected);
 const selectedPart=draft?.parts.find(p=>p.id===part);
 return <main className="qcmShell">
  <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><Link href="/admin" className="backLink">Administration</Link></header>
  <section className="qcmCard objectiveDiagnostic">
   <p className="eyebrow">ADMINISTRATION · EXAMENS BLANCS</p><h1>Sujets blancs à relire</h1>
   <p>Consultation éditoriale uniquement. Les sujets originaux sont distincts des annales et ne sont pas accessibles aux candidats. Aucune publication ou validation n’est enregistrée ici.</p>
   {error&&<div role="alert" className="authError">{error} <button type="button" className="secondaryLink" onClick={()=>setRetry(x=>x+1)}>Réessayer</button></div>}
   {drafts===null&&!error&&<p role="status">Chargement…</p>}
   {drafts?.length===0&&<p>Aucun sujet disponible à relire.</p>}
   {drafts&&drafts.length>0&&<label>Version<select value={selected} onChange={e=>{setSelected(e.target.value);setPart("text-document-qcm");setShowCorrections(false)}}>{drafts.map(d=><option key={d.id+":"+d.version} value={d.id+":"+d.version}>{d.title} · v{d.version} · Brouillon</option>)}</select></label>}
   {draft&&<>
    <h2>{draft.title}</h2><p><strong>Brouillon non publié · v{draft.version}</strong> · Externe classique · {draft.authoredAt}</p>
    <p>{draft.parts.map(p=>p.questions.length+" questions / "+p.durationMinutes+" min "+p.title.toLowerCase()).join(" · ")}</p>
    <p>{draft.scoring.note}</p>
    <p>Relectures humaines requises : sources et conformité du programme, puis pédagogie, corrections indépendantes et niveau de difficulté. Aucune relecture enregistrée.</p>
    <details><summary>Références de cadrage</summary><ul>{draft.sources.map(s=><li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> — {s.reference}</li>)}</ul></details>
    <label>Épreuve<select value={part} onChange={e=>{setPart(e.target.value as FullMockPartId);setShowCorrections(false)}}>{draft.parts.map(p=><option key={p.id} value={p.id}>{p.title} · {p.durationMinutes} min</option>)}</select></label>
    <label><input type="checkbox" checked={showCorrections} onChange={e=>setShowCorrections(e.target.checked)}/> Afficher les corrections</label>
   </>}
  </section>
  {selectedPart&&<>
   <section className="qcmCard objectiveDiagnostic"><h2>{selectedPart.title}</h2><p>{selectedPart.instructions}</p>
   {selectedPart.documents.length>0&&<details open><summary>Dossier de lecture original</summary>{selectedPart.documents.map(s=><article key={s.id}><h3>{s.title}</h3><p>{s.text}</p></article>)}</details>}
   </section>
   {selectedPart.questions.map((q,index)=><section className="qcmCard objectiveDiagnostic" key={q.id}>
    <h3>{index+1}. {q.prompt}</h3>
    <ul>{q.options.map(o=><li key={o.id}>{o.id}. {o.text}{showCorrections&&q.correctOptionIds.includes(o.id)&&<strong> · Correct</strong>}</li>)}</ul>
    {showCorrections&&<><p><strong>Réponse : {q.correctOptionIds.join(", ")}</strong></p><p>{q.explanation}</p><small>Objectifs : {q.objectiveIds.join(", ")}{q.evidenceSectionIds.length>0?" · Passages : "+q.evidenceSectionIds.join(", "):""}</small></>}
   </section>)}
  </>}
 </main>
}
