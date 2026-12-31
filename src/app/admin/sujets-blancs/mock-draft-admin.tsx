"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import type {FullMockDraft,FullMockPartId} from "@/planning/full-mock-subject";
import type {MockRevisionAction} from "@/planning/full-mock-authoring";
import {MockSubjectEditor} from "./mock-subject-editor";
import {canPublishMock,type MockPublicationAction,type MockPublicationState,type MockPublicationStatus} from "@/planning/full-mock-publication";
import type {MockReviewState,MockReviewAction,MockReviewDecision,MockReviewStage,MockReviewProgress} from "@/planning/full-mock-review";

const stageLabels:Record<MockReviewStage,string>={source:"Sources et conformité",pedagogical:"Pédagogie et corrections",expert:"Validation expert SPV"};
const progressLabels:Record<MockReviewProgress,string>={"awaiting-source":"Sources à relire","awaiting-pedagogical":"Pédagogie à relire","awaiting-expert":"Expertise SPV requise","correction-required":"Correction nécessaire",reviewed:"Relectures requises approuvées"};

const publicationLabels:Record<MockPublicationStatus,string>={unpublished:"Brouillon non publié",active:"Publié · accessible aux candidats",superseded:"Ancienne publication remplacée",withdrawn:"Publication retirée"};
export function MockDraftAdmin(){
 const [drafts,setDrafts]=useState<FullMockDraft[]|null>(null);
 const [reviewStates,setReviewStates]=useState<MockReviewState[]>([]);
 const [publicationStates,setPublicationStates]=useState<MockPublicationState[]>([]),[canManagePublication,setCanManagePublication]=useState(false);
 const [publicationConfirm,setPublicationConfirm]=useState<MockPublicationAction|null>(null),[withdrawReason,setWithdrawReason]=useState("");
 const [canAuthor,setCanAuthor]=useState(false),[editorOpen,setEditorOpen]=useState(false);
 const [decision,setDecision]=useState<MockReviewDecision>("approved"),[comment,setComment]=useState(""),[confirm,setConfirm]=useState<MockReviewAction|null>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const guard=useRef(false);
 const [selected,setSelected]=useState(""),[part,setPart]=useState<FullMockPartId>("text-document-qcm");
 const [showCorrections,setShowCorrections]=useState(false),[error,setError]=useState(""),[retry,setRetry]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setDrafts(null);setSelected("");setError("");setShowCorrections(false);setReviewStates([]);setPublicationStates([]);setCanManagePublication(false);setPublicationConfirm(null);setWithdrawReason("");setCanAuthor(false);setEditorOpen(false);setConfirm(null);setComment("");setDecision("approved");
  void (async()=>{
   try{
    const r=await fetch("/api/admin/mock-subjects",{cache:"no-store",credentials:"same-origin",signal:controller.signal});
    const p=await r.json();if(!r.ok)throw new Error(p.error?.message??"Sujets indisponibles.");
    if(controller.signal.aborted)return;
    const items=p.data.drafts as FullMockDraft[];
    setDrafts(items);setCanAuthor(p.data.canAuthor===true);setCanManagePublication(p.data.canManagePublication===true);setPublicationStates(p.data.publicationStates as MockPublicationState[]);setReviewStates(p.data.reviewStates as MockReviewState[]);setSelected(items[0]?items[0].id+":"+items[0].version:"");
   } catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Sujets indisponibles.")}
  })();
  return ()=>controller.abort();
 },[retry]);
 const draft=drafts?.find(d=>d.id+":"+d.version===selected);
 const selectedPart=draft?.parts.find(p=>p.id===part);
 const review=reviewStates.find(s=>s.subjectId===draft?.id&&s.version===draft?.version);
 const publication=publicationStates.find(s=>s.subjectId===draft?.id&&s.version===draft?.version);
 const canPublish=canPublishMock(canManagePublication,review,publication);
 const canWithdraw=canManagePublication&&publication?.status==="active";
 function previewPublication(action:"publish"|"withdraw"){
  if(!draft||busy||error||confirm||editorOpen||publicationConfirm)return;
  if(action==="publish"&&!canPublish||action==="withdraw"&&(!canWithdraw||!withdrawReason.trim()))return;
  setNotice("");setPublicationConfirm(action==="publish"?{action,subjectId:draft.id,version:draft.version,confirmed:true}:{action,subjectId:draft.id,version:draft.version,reason:withdrawReason.trim(),confirmed:true});
 }
 async function savePublication(){
  if(!publicationConfirm||guard.current)return;
  guard.current=true;setBusy(true);setError("");setNotice("");
  try{
   const r=await fetch("/api/admin/mock-subjects",{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(publicationConfirm)});
   const p=await r.json();if(!r.ok)throw new Error(p.error?.message??"Décision non enregistrée.");
   const updated=p.data as MockPublicationState;
   setPublicationStates(current=>current.map(v=>v.subjectId!==updated.subjectId?v:v.version===updated.version?updated:updated.status==="active"&&v.status==="active"?{...v,status:"superseded"}:v));
   setPublicationConfirm(null);setWithdrawReason("");setNotice(updated.status==="active"?"Cette version a été publiée. Les candidats de la voie concernée peuvent démarrer ses épreuves.":"Publication retirée. Aucun nouveau départ n’est possible ; les épreuves commencées et l’historique sont conservés.");
  }catch(e){setError((e instanceof Error?e.message:"Décision indisponible.")+" Actualise avant une nouvelle tentative.");setPublicationConfirm(null);}
  finally{guard.current=false;setBusy(false)}
 }
 function previewReview(){
  if(!draft||!review?.reviewableStage||busy||publicationConfirm)return;
  if(decision==="rejected"&&!comment.trim()){setError("Précise le motif du refus.");return}
  setError("");setNotice("");setConfirm({action:"review",subjectId:draft.id,version:draft.version,stage:review.reviewableStage,decision,comment:comment.trim()||null,confirmed:true});
 }
 async function saveReview(){
  if(!confirm||guard.current)return;
  guard.current=true;setBusy(true);setError("");setNotice("");
  try{
   const r=await fetch("/api/admin/mock-subjects",{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(confirm)});
   const p=await r.json();if(!r.ok)throw new Error(p.error?.message??"Relecture non enregistrée.");
   const updated=p.data as MockReviewState;
   setReviewStates(current=>current.map(s=>s.subjectId===updated.subjectId&&s.version===updated.version?updated:s));
   setConfirm(null);setComment("");setDecision("approved");setNotice("Relecture enregistrée. Aucune publication automatique.");
  }catch(e){setError((e instanceof Error?e.message:"Relecture indisponible.")+" Actualise avant une nouvelle tentative.");setConfirm(null);}
  finally{guard.current=false;setBusy(false)}
 }

 async function saveRevision(action:MockRevisionAction){
  if(guard.current)throw new Error("Un enregistrement est déjà en cours.");
  guard.current=true;setBusy(true);setError("");setNotice("");
  try{
   const r=await fetch("/api/admin/mock-subjects",{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(action)});
   const p=await r.json();if(!r.ok)throw new Error(p.error?.message??"Version non enregistrée.");
   const saved=p.data as {draft:FullMockDraft;reviewState:MockReviewState};
   setDrafts(current=>[saved.draft,...(current??[])]);
   setPublicationStates(current=>[{subjectId:saved.draft.id,version:saved.draft.version,status:"unpublished",publishedAt:null,withdrawnAt:null,reason:null},...current]);
   setReviewStates(current=>[saved.reviewState,...current.map(v=>v.subjectId===saved.draft.id?{...v,latest:false,reviewableStage:null}:v)]);
   setSelected(saved.draft.id+":"+saved.draft.version);setPart("text-document-qcm");setShowCorrections(false);setEditorOpen(false);setComment("");setDecision("approved");
   setNotice("Nouvelle version privée enregistrée. Les relectures sont à refaire.");
  }finally{guard.current=false;setBusy(false)}
 }
 return <main className="qcmShell">
  <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><Link href="/admin" className="backLink">Administration</Link></header>
  <section className="qcmCard objectiveDiagnostic">
   <p className="eyebrow">ADMINISTRATION · EXAMENS BLANCS</p><h1>Sujets blancs à relire</h1>
   <p>Espace éditorial privé. Les relectures concernent uniquement la version sélectionnée et ne publient jamais le sujet. Les candidats n’ont pas accès aux brouillons.</p>
   {error&&<div role="alert" className="authError">{error} <button type="button" className="secondaryLink" disabled={busy} onClick={()=>setRetry(x=>x+1)}>Actualiser</button></div>}
   {notice&&<p role="status">{notice}</p>}
   {drafts===null&&!error&&<p role="status">Chargement…</p>}
   {drafts?.length===0&&<p>Aucun sujet disponible à relire.</p>}
   {drafts&&drafts.length>0&&<label>Version<select aria-label="Version" disabled={busy||!!confirm||!!publicationConfirm||editorOpen} value={selected} onChange={e=>{setSelected(e.target.value);setPart("text-document-qcm");setShowCorrections(false);setConfirm(null);setPublicationConfirm(null);setWithdrawReason("");setComment("");setNotice("");setError("");setDecision("approved")}}> {drafts.map(d=><option key={d.id+":"+d.version} value={d.id+":"+d.version}>{d.title} · v{d.version} · {d.track==="external-classic"?"Classique":"SPV"} · {publicationLabels[publicationStates.find(s=>s.subjectId===d.id&&s.version===d.version)?.status??"unpublished"]}</option>)}</select></label>}
   {draft&&<>
    <h2>{draft.title}</h2><p><strong>{publicationLabels[publication?.status??"unpublished"]} · v{draft.version}</strong> · {draft.track==="external-classic"?"Externe classique":"Externe SPV"} · {draft.authoredAt}</p>
    <p>{draft.parts.map(p=>p.questions.length+" questions / "+p.durationMinutes+" min "+p.title.toLowerCase()).join(" · ")}</p>
    <p>{draft.scoring.note}</p>
    {canAuthor&&review?.latest&&!editorOpen&&!confirm&&!publicationConfirm&&<button type="button" className="primaryLink" disabled={busy} onClick={()=>{setEditorOpen(true);setError("");setNotice("")}}>Créer une nouvelle version corrigée</button>}
    <p>Relectures humaines requises : sources et conformité du programme, puis pédagogie, corrections indépendantes et niveau de difficulté. {draft.track==="external-spv"?"Une validation finale par un expert SPV qualifié est obligatoire.":""}</p>
    {!editorOpen&&<><details><summary>Références de cadrage</summary><ul>{draft.sources.map(s=><li key={s.url+":"+s.reference}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> — {s.reference}</li>)}</ul></details>
    <label>Épreuve<select aria-label="Épreuve" value={part} onChange={e=>{setPart(e.target.value as FullMockPartId);setShowCorrections(false)}}>{draft.parts.map(p=><option key={p.id} value={p.id}>{p.title} · {p.durationMinutes} min</option>)}</select></label>
    <label><input type="checkbox" checked={showCorrections} onChange={e=>setShowCorrections(e.target.checked)}/> Afficher les corrections</label></>}
   </>}
  </section>
  {draft&&editorOpen&&<MockSubjectEditor key={selected} base={draft} busy={busy} onCancel={()=>setEditorOpen(false)} onSave={saveRevision}/>}
  {!editorOpen&&draft&&review&&<section className="qcmCard objectiveDiagnostic">
   <h2>Relectures de la version {draft.version}</h2>
   <p role="status"><strong>{progressLabels[review.progress]}</strong>{!review.latest?" · Version antérieure":""}</p>
   {review.entries.length===0?<p>Aucune relecture enregistrée.</p>:<ul>{review.entries.map(e=><li key={e.stage}><strong>{stageLabels[e.stage]} : {e.decision==="approved"?"Approuvée":"Refusée"}</strong><p>{new Date(e.recordedAt).toLocaleString("fr-FR")}</p>{e.comment&&<p>{e.comment}</p>}</li>)}</ul>}
   {review.isOwnVersion&&<p>L’auteur ne peut pas valider sa propre version.</p>}
   {review.progress==="correction-required"&&<p>Une nouvelle version corrigée nécessitera de nouvelles relectures.</p>}
   {review.progress==="reviewed"&&<p>Les relectures requises sont enregistrées. La publication relève d’une décision administrative distincte.</p>}
   {review.reviewableStage&&!confirm&&!publicationConfirm&&<>
    <h3>{stageLabels[review.reviewableStage]}</h3>
    <p>{review.reviewableStage==="source"?"Vérifie les références, le périmètre et les modalités d’entraînement non officielles.":review.reviewableStage==="expert"?"Expertise SPV : contrôle la conformité des connaissances au référentiel en vigueur et la justesse des corrigés.":"Résous les questions sans la clé, contrôle les choix, explications, indices croisés et niveau de difficulté."}</p>
    <label>Décision<select aria-label="Décision" disabled={busy} value={decision} onChange={e=>setDecision(e.target.value as MockReviewDecision)}><option value="approved">Approuver cette étape</option><option value="rejected">Refuser et demander correction</option></select></label>
    <label>Commentaire<textarea aria-label="Commentaire" value={comment} disabled={busy} maxLength={2000} onChange={e=>setComment(e.target.value)} placeholder={decision==="rejected"?"Motif obligatoire":"Commentaire facultatif"}/></label>
    <button type="button" className="primaryLink" disabled={busy||decision==="rejected"&&!comment.trim()} onClick={previewReview}>Prévisualiser la décision</button>
   </>}
   {confirm&&<div className="qcmCard" role="group" aria-label="Confirmation de relecture">
    <h3>Confirmer cette relecture ?</h3><p>{draft.title} · v{confirm.version} · {stageLabels[confirm.stage]} · {confirm.decision==="approved"?"Approbation":"Refus"}</p>
    {confirm.comment&&<p>{confirm.comment}</p>}
    <p>Cette décision humaine sera enregistrée définitivement sur cette version. Elle ne publie pas le sujet.</p>
    <button type="button" className="secondaryLink" disabled={busy} onClick={()=>setConfirm(null)}>Annuler</button>
    <button type="button" className="primaryLink" disabled={busy} onClick={()=>void saveReview()}>{busy?"Enregistrement…":"Confirmer la relecture"}</button>
   </div>}
  </section>}
  {!editorOpen&&draft&&publication&&<section className="qcmCard objectiveDiagnostic">
   <h2>Publication de la version {draft.version}</h2>
   <p role="status"><strong>{publicationLabels[publication.status]}</strong></p>
   {publication.publishedAt&&<p>Publication : {new Date(publication.publishedAt).toLocaleString("fr-FR")}</p>}
   {publication.withdrawnAt&&<><p>Retrait : {new Date(publication.withdrawnAt).toLocaleString("fr-FR")}</p><p>Motif : {publication.reason}</p></>}
   {publication.status==="unpublished"&&(!canPublish?<p>Non accessible aux candidats. La dernière version doit avoir toutes les relectures requises positives et être publiée explicitement par un administrateur qui n’en est pas l’auteur.</p>:<p>Publication possible : les relectures requises sont positives. Vérifie le sujet et le corrigé avant de confirmer l'accès candidat.</p>)}
   {publication.status==="superseded"&&<p>Cette version n’est plus proposée pour de nouveaux départs. Les épreuves déjà commencées et l’historique sont conservés.</p>}
   {publication.status==="withdrawn"&&<p>Aucun nouveau départ. Une version corrigée devra être validée puis publiée ; aucune ancienne version ne réapparaît automatiquement.</p>}
   {!publicationConfirm&&!confirm&&canPublish&&<button type="button" className="primaryLink" disabled={busy||!!error} onClick={()=>previewPublication("publish")}>Prévisualiser la publication</button>}
   {!publicationConfirm&&!confirm&&canWithdraw&&<>
    <label>Motif du retrait<textarea aria-label="Motif du retrait" maxLength={2000} value={withdrawReason} disabled={busy} onChange={e=>setWithdrawReason(e.target.value)}/></label>
    <button type="button" className="secondaryLink" disabled={busy||!!error||!withdrawReason.trim()} onClick={()=>previewPublication("withdraw")}>Prévisualiser le retrait</button>
   </>}
   {publicationConfirm&&<div className="qcmCard" role="group" aria-label="Confirmation de publication ou retrait">
    <h3>{publicationConfirm.action==="publish"?"Confirmer la publication ?":"Confirmer le retrait ?"}</h3>
    <p>{draft.title} · v{publicationConfirm.version} · {draft.track==="external-classic"?"Externe classique":"Externe SPV"}</p>
    {publicationConfirm.action==="publish"?<p>Cette version validée deviendra accessible aux candidats de cette voie. Elle remplacera toute publication précédente pour les nouveaux départs. La décision sera enregistrée définitivement.</p>:<><p>Motif : {publicationConfirm.reason}</p><p>Les nouveaux départs seront bloqués, sans rendre une ancienne version disponible. Les épreuves commencées et leurs corrections restent conservées.</p></>}
    <button type="button" className="secondaryLink" disabled={busy} onClick={()=>setPublicationConfirm(null)}>Annuler</button>
    <button type="button" className="primaryLink" disabled={busy} onClick={()=>void savePublication()}>{busy?"Enregistrement…":publicationConfirm.action==="publish"?"Confirmer la publication":"Confirmer le retrait"}</button>
   </div>}
  </section>}
  {!editorOpen&&selectedPart&&<>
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
