"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import type {ExamTrack} from "@/planning/types";
import {filterLessonAdminCoverage,type LessonCoverageFilter,type LessonAdminWorkspace,type LessonEditorial,type LessonStage} from "@/planning/lessons";
import type {LessonMutation} from "@/auth/neon-lesson-repository";
import {LessonEditor} from "./lesson-editor";
import {LessonContentView} from "../../candidat/apprendre/lesson-content";
const endpoint="/api/admin/lessons";
const stageLabels:Record<LessonStage,string>={source:"Sources",pedagogical:"Pédagogie",expert:"Expertise"};
export function LessonAdmin(){
 const [track,setTrack]=useState<ExamTrack>("external-classic"),[chapter,setChapter]=useState(""),[workspace,setWorkspace]=useState<LessonAdminWorkspace|null>(null);
 const [selectedId,setSelectedId]=useState(""),[comment,setComment]=useState(""),[notice,setNotice]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState<Exclude<LessonMutation,{action:"create-version"}>|null>(null);
 const [domain,setDomain]=useState(""),[filter,setFilter]=useState<LessonCoverageFilter>("all");
 const [editorOpen,setEditorOpen]=useState(false);
 const sequence=useRef(0),mutationGuard=useRef(false);
 const load=useCallback(async(t:ExamTrack,ch:string,keep?:string)=>{
  const seq=++sequence.current;setBusy(true);setError("");setWorkspace(null);setSelectedId("");setConfirm(null);setComment("");setEditorOpen(false);
  try{
   const r=await fetch(endpoint+"?track="+encodeURIComponent(t)+(ch?"&chapter="+encodeURIComponent(ch):""),{cache:"no-store",credentials:"same-origin"});
   const p=await r.json();if(!r.ok)throw new Error(p.error?.message??"Réessaie.");
   if(seq===sequence.current){const w=p.data as LessonAdminWorkspace;setWorkspace(w);setSelectedId(w.selected?.versions.find(v=>v.id===keep)?.id??w.selected?.versions[0]?.id??"");}
  }catch(e){if(seq===sequence.current)setError(e instanceof Error?e.message:"Fiches indisponibles.")}
  finally{if(seq===sequence.current)setBusy(false)}
 },[]);
 useEffect(()=>{void load("external-classic","");return()=>{++sequence.current}},[load]);
 function change(t:ExamTrack,ch:string){if(t!==track){setDomain("");setFilter("all");}setTrack(t);setChapter(ch);setNotice("");void load(t,ch)}
 const selected=workspace?.selected?.versions.find(v=>v.id===selectedId);
 const latest=workspace?.selected?.versions[0]??null;
 const visible=workspace?filterLessonAdminCoverage(workspace.chapters,domain,filter):[];
 const domains=workspace?Array.from(new Map(workspace.chapters.map(c=>[c.domainId,c.domainTitle])).entries()):[];
 const askReview=(s:LessonEditorial,stage:LessonStage,decision:"approved"|"rejected")=>{setConfirm({action:"review",id:s.id,track:s.track,chapterId:s.chapterId,stage,decision,comment:comment.trim()||null});};
 async function perform(){
  if(!confirm||mutationGuard.current)return;
  mutationGuard.current=true;setBusy(true);setError("");setNotice("");
  try{
   const r=await fetch(endpoint,{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(confirm)});
   const p=await r.json();if(!r.ok)throw new Error(p.error?.message??"Réessaie.");
   setNotice(confirm.action==="publish"?"Fiche publiée pour la voie sélectionnée.":"Relecture enregistrée.");
   await load(track,chapter,confirm.id);
  }catch(e){setError(e instanceof Error?e.message:"Impossible d'enregistrer.");setConfirm(null);}
  finally{mutationGuard.current=false;setBusy(false)}
 }
 async function saveDraft(action:Extract<LessonMutation,{action:"create-version"}>){
  if(mutationGuard.current)return;
  mutationGuard.current=true;setBusy(true);setError("");setNotice("");
  try{
   const r=await fetch(endpoint,{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(action)});
   const p=await r.json();if(!r.ok)throw new Error(p.error?.message??"Réessaie.");
   setNotice("Nouveau brouillon v"+p.data.version+" enregistré. Il reste privé et doit être relu.");
   await load(track,chapter,p.data.id);
  }catch(e){setError(e instanceof Error?e.message:"Impossible d’enregistrer le brouillon.");}
  finally{mutationGuard.current=false;setBusy(false)}
 }
 return <main className="qcmShell">
  <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><Link href="/admin" className="backLink">Administration QCM</Link></header>
  <section className="qcmCard objectiveDiagnostic">
   <p className="eyebrow">ADMINISTRATION · BIBLIOTHÈQUE</p><h1>Fiches de cours</h1>
   <p>Les brouillons restent privés. Vérifie les sources, la qualité de l'explication et les exercices avant toute décision. Une relecture qualifiée supplémentaire est requise pour les domaines concernés. Les versions sont immuables : une correction éditoriale nécessite une nouvelle version.</p>
   {error&&<div role="alert" className="authError">{error} <button type="button" className="secondaryLink" disabled={busy||editorOpen} onClick={()=>void load(track,chapter)}>Réessayer</button></div>}
   {notice&&<p role="status">{notice}</p>}
   <label>Voie<select aria-label="Voie" value={track} disabled={busy||editorOpen} onChange={e=>change(e.target.value as ExamTrack,"")}><option value="external-classic">Concours externe classique</option><option value="external-spv">Concours externe réservé aux SPV</option></select></label>
   {busy&&<p role="status">Chargement…</p>}
   {workspace&&<><p><strong>{workspace.chapters.filter(c=>c.available).length}/{workspace.chapters.length}</strong> chapitres publiés · <strong>{workspace.chapters.reduce((sum,c)=>sum+c.draftCount,0)}</strong> versions brouillons · <strong>{workspace.chapters.filter(c=>!c.available&&c.draftCount===0).length}</strong> chapitres sans fiche.</p>
   <label>Domaine<select aria-label="Domaine" value={domain} disabled={busy||!!confirm||editorOpen} onChange={e=>{setDomain(e.target.value);if(chapter)change(track,"")}}><option value="">Tous les domaines</option>{domains.map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
   <label>État des fiches<select aria-label="État des fiches" value={filter} disabled={busy||!!confirm||editorOpen} onChange={e=>{setFilter(e.target.value as LessonCoverageFilter);if(chapter)change(track,"")}}><option value="all">Tous les états</option><option value="draft-only">Brouillons sans fiche publiée</option><option value="with-drafts">Avec brouillon</option><option value="published">Avec fiche publiée</option><option value="missing">Sans fiche</option></select></label>
   <p role="status">{visible.length} chapitre(s) correspondant à ces filtres.</p>
   <label>Chapitre<select aria-label="Chapitre" value={chapter} disabled={busy||editorOpen} onChange={e=>change(track,e.target.value)}><option value="">Tous les chapitres</option>{visible.map(c=><option key={c.chapterId} value={c.chapterId}>{c.title} · {c.available?"Publié":c.draftCount?"À relire":"Sans fiche"}</option>)}</select></label>
   {!chapter&&visible.length===0&&<p>Aucun chapitre ne correspond à ces filtres.</p>}
   {!chapter&&<ul className="homeSessions">{visible.map(c=><li key={c.chapterId}><span>{c.title}<small>{c.available?"Publié":c.draftCount?"Non publié":"Sans fiche"}{c.draftCount>0&&` · ${c.draftCount} brouillon(s)`}</small></span><button type="button" className="secondaryLink" disabled={busy} onClick={()=>change(track,c.chapterId)}>Consulter</button></li>)}</ul>}</>}
  </section>
  {workspace?.selected&&<section className="qcmCard objectiveDiagnostic">
    {workspace.canAuthor&&!editorOpen&&(!latest||selected?.id===latest.id)&&<button type="button" className="primaryLink" disabled={busy||!!confirm} onClick={()=>{setEditorOpen(true);setError("");setNotice("")}}>{latest?"Créer une nouvelle version corrigée":"Créer la première fiche"}</button>}
    {editorOpen?<LessonEditor key={track+":"+chapter+":"+(latest?.id??"new")} track={track} chapterId={chapter} base={latest} busy={busy} onCancel={()=>{setEditorOpen(false);setError("")}} onSave={saveDraft}/>:workspace.selected.versions.length===0?<p>Aucune version n'a encore été rédigée pour ce chapitre.</p>:<>
      <label>Version<select aria-label="Version" value={selectedId} disabled={busy} onChange={e=>{setSelectedId(e.target.value);setComment("");setConfirm(null)}}>{workspace.selected.versions.map(v=><option key={v.id} value={v.id}>v{v.version} · {v.status==="draft"?"Brouillon":v.status==="published"?"Publié":"Archivé"}</option>)}</select></label>
      {selected&&<>
        <p><strong>{selected.status==="draft"?"BROUILLON — NON PUBLIÉ":selected.status==="published"?"PUBLIÉ":"ARCHIVÉ"}</strong> · {selected.chapterId} · v{selected.version}{!selected.isLatest?" · Version historique":""}</p>
        {!selected.isLatest&&<p>Cette version est conservée pour l’historique. Choisis la version la plus récente pour la relire ou la corriger.</p>}
        <LessonContentView content={selected.content}/>
        <h3>Validations</h3>
        <ul className="weeklySuggestions">{(["source","pedagogical",...(selected.requiresExpertValidation?["expert"]:[])] as LessonStage[]).map(stage=>{
          const rev=selected.reviews.find(r=>r.stage===stage);return <li key={stage}><strong>{stageLabels[stage]} : {rev?(rev.decision==="approved"?"Approuvée":"Refusée"):"En attente"}</strong>{rev?.comment&&<p>{rev.comment}</p>}</li>
        })}</ul>
        {selected.canReview.length>0&&<><label>Commentaire de relecture (obligatoire en cas de refus)<textarea value={comment} maxLength={2000} onChange={e=>setComment(e.target.value)} disabled={busy||!!confirm}/></label>
         {selected.canReview.map(stage=><div className="assessmentActions" key={stage}><strong>{stageLabels[stage]}</strong><button type="button" className="secondaryLink" disabled={busy||!!confirm} onClick={()=>askReview(selected,stage,"approved")}>Approuver {stageLabels[stage].toLowerCase()}</button><button type="button" className="secondaryLink" disabled={busy||!!confirm||!comment.trim()} onClick={()=>askReview(selected,stage,"rejected")}>Refuser</button></div>)}</>}
        {selected.canPublish&&<button type="button" className="primaryLink" disabled={busy||!!confirm} onClick={()=>setConfirm({action:"publish",id:selected.id,track:selected.track,chapterId:selected.chapterId})}>Publier cette version</button>}
        {confirm&&<div className="candidateProgramWarnings" role="group" aria-label="Confirmer la décision éditoriale"><p>{confirm.action==="publish"?"Confirmer la publication pour les candidats de cette voie ?":`Confirmer la relecture ${stageLabels[confirm.stage]} : ${confirm.decision==="approved"?"approbation":"refus"} ?`} Cette décision est enregistrée.</p><div className="assessmentActions"><button type="button" className="primaryLink" disabled={busy} onClick={()=>void perform()}>Confirmer</button><button type="button" className="secondaryLink" disabled={busy} onClick={()=>setConfirm(null)}>Annuler</button></div></div>}
      </>}
    </>}
  </section>}
 </main>;
}
