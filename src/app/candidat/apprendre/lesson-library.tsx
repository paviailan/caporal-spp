"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import type {LessonCandidateWorkspace} from "@/planning/lessons";
import {getTrackPedagogicalCatalog} from "@/planning/catalog";
import {ContentReportButton} from "../components/content-report-button";
import {LessonContentView} from "./lesson-content";
const endpoint="/api/candidate/lessons";
export function LessonLibrary(){
 const router=useRouter(),sequence=useRef(0);
 const [workspace,setWorkspace]=useState<LessonCandidateWorkspace|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [chapter,setChapter]=useState("");
 const load=useCallback(async(chapterId:string)=>{
  const seq=++sequence.current;setBusy(true);setError("");setChapter(chapterId);
  try{
   const r=await fetch(endpoint+(chapterId?"?chapter="+encodeURIComponent(chapterId):""),{cache:"no-store",credentials:"same-origin"});
   if(r.status===401){router.replace("/connexion");return}
   const p=await r.json();if(!r.ok)throw new Error(p.error?.message??"Réessaie.");
   if(seq===sequence.current)setWorkspace(p.data);
  }catch(e){if(seq===sequence.current){setError(e instanceof Error?e.message:"Bibliothèque indisponible.");setWorkspace(null);}}
  finally{if(seq===sequence.current)setBusy(false)}
 },[router]);
 useEffect(()=>{void load(new URLSearchParams(window.location.search).get("chapter")??"");return()=>{++sequence.current}},[load]);
 function select(id:string){window.history.replaceState(null,"",id?"?chapter="+encodeURIComponent(id):"/candidat/apprendre");void load(id)}
 const catalog=workspace?getTrackPedagogicalCatalog(workspace.track):null,selected=workspace?.selected;
 const objectiveLabels=selected?catalog?.domains.flatMap(d=>d.chapters).find(ch=>ch.id===selected.chapterId)?.learningObjectives:undefined;
 return <main className="qcmShell">
  <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><Link href="/candidat" className="backLink">Mon espace</Link></header>
  <section className="qcmCard objectiveDiagnostic">
   <p className="eyebrow">APPRENDRE · MA VOIE</p><h1>Mes fiches de cours</h1>
   <p>Cette bibliothèque suit les chapitres du programme de ta voie. Seules les fiches relues et publiées sont accessibles. Les autres chapitres sont en préparation.</p><Link className="primaryLink" href="/candidat/contenus-provisoires">Accéder aux fiches en cours de relecture (bêta)</Link>
   {error&&<div role="alert" className="authError">{error} <button type="button" className="secondaryLink" disabled={busy} onClick={()=>void load(chapter)}>Réessayer</button> <button type="button" className="secondaryLink" disabled={busy} onClick={()=>select("")}>Tous les chapitres</button></div>}
   {busy&&<p role="status">Chargement…</p>}
   {workspace&&<p><strong>{workspace.chapters.filter(c=>c.available).length}/{workspace.chapters.length}</strong> chapitres avec fiche publiée · {workspace.track==="external-classic"?"Voie classique":"Voie SPV"}</p>}
  </section>
  {workspace&&<section className="qcmCard objectiveDiagnostic">
    <h2>Choisir un chapitre</h2>
    <label>Chapitre<select aria-label="Chapitre" value={chapter} disabled={busy} onChange={event=>select(event.target.value)}><option value="">Tous les chapitres</option>{workspace.chapters.map(c=><option key={c.chapterId} value={c.chapterId}>{c.title} · {c.available?"Disponible":"En préparation"}</option>)}</select></label>
    {selected&&selected.chapterId===chapter?<>
      <h3>Objectifs du chapitre</h3><ul className="weeklySuggestions">{objectiveLabels?.map((t,i)=><li key={i}>{t}</li>)}</ul>
      {selected.lesson?<><LessonContentView content={selected.lesson.content}/><ContentReportButton key={selected.lesson.id} target={{kind:"lesson",lessonId:selected.lesson.id}} label="Signaler une erreur dans cette fiche"/></>:<p><strong>Fiche en préparation.</strong> Le cours n'est pas encore publié. Tu peux consulter les QCM disponibles pour ce chapitre.</p>}
      <Link href={"/candidat/qcm?chapter="+encodeURIComponent(chapter)} className="secondaryLink">M'entraîner aux QCM de ce chapitre</Link>
      <button type="button" className="secondaryLink" disabled={busy} onClick={()=>select("")}>Revenir à la bibliothèque</button>
    </>:!busy&&<>
      {catalog?.domains.map(d=><div key={d.id}><h3>{d.officialLabel}</h3><ul className="homeSessions">{workspace.chapters.filter(c=>c.domainId===d.id).map(c=><li key={c.chapterId}><span>{c.title}<small>{c.available?"Fiche publiée":"En préparation"}</small></span><button type="button" className="secondaryLink" onClick={()=>select(c.chapterId)}>{c.available?"Lire":"Voir le chapitre"}</button></li>)}</ul></div>)}
    </>}
  </section>}
 </main>;
}
