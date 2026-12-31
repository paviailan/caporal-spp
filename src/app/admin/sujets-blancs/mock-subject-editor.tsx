"use client";
import {useState} from "react";
import {createMockRevisedDraft,editableMockContent,type MockEditableContent,type MockRevisionAction} from "@/planning/full-mock-authoring";
import {MOCK_OPTION_IDS,type FullMockDraft,type MockPartDraft,type MockQuestion,type MockOptionId} from "@/planning/full-mock-subject";
import {getTrackPedagogicalCatalog} from "@/planning/catalog";

type Props={base:FullMockDraft;busy:boolean;onCancel:()=>void;onSave:(action:MockRevisionAction)=>Promise<void>};
const toggle=<T extends string>(items:T[],value:T)=>items.includes(value)?items.filter(v=>v!==value):[...items,value];

export function MockSubjectEditor({base,busy,onCancel,onSave}:Props){
 const [content,setContent]=useState<MockEditableContent>(()=>structuredClone(editableMockContent(base)));
 const [partIndex,setPartIndex]=useState(0),[questionIndex,setQuestionIndex]=useState(0),[docIndex,setDocIndex]=useState(0),[sourceIndex,setSourceIndex]=useState(0);
 const [preview,setPreview]=useState<FullMockDraft|null>(null),[error,setError]=useState("");
 const part=content.parts[partIndex],q=part.questions[questionIndex],doc=part.documents[docIndex],source=content.sources[sourceIndex];
 const domains=getTrackPedagogicalCatalog(base.track).domains.filter(d=>(d.id==="text-document")===(partIndex===0));
 const changePart=(fn:(part:MockPartDraft)=>MockPartDraft)=>setContent(c=>({...c,parts:c.parts.map((p,i)=>i===partIndex?fn(p):p)}));
 const changeQuestion=(fn:(question:MockQuestion)=>MockQuestion)=>changePart(p=>({...p,questions:p.questions.map((v,i)=>i===questionIndex?fn(v):v)}));
 function makePreview(){
  try{setPreview(createMockRevisedDraft(base,content,new Date().toISOString().slice(0,10)));setError("")}
  catch(e){setError(e instanceof Error?e.message:"Structure invalide.")}
 }
 async function save(){
  if(!preview||busy)return;
  try{setError("");await onSave({action:"create-version",subjectId:base.id,baseVersion:base.version,content:editableMockContent(preview),confirmed:true})}
  catch(e){setError(e instanceof Error?e.message:"Impossible d’enregistrer la version.")}
 }
 const changedQuestions=preview?.parts.flatMap((p,i)=>p.questions.filter((q,j)=>JSON.stringify(q)!==JSON.stringify(base.parts[i].questions[j])))??[];
 const changedDocs=preview?.parts.flatMap((p,i)=>p.documents.filter((d,j)=>JSON.stringify(d)!==JSON.stringify(base.parts[i].documents[j])))??[];
 return <section className="qcmCard objectiveDiagnostic">
  <h2>Corriger le sujet · v{base.version+1}</h2><p>La version v{base.version} restera intacte. Aucune relecture ne sera reprise ; cette version restera privée et non publiée.</p>
  {error&&<p role="alert" className="authError">{error}</p>}
  {preview?<div role="group" aria-label="Confirmation de nouvelle version">
   <h3>Prévisualisation de la nouvelle version</h3>
   <p><strong>{preview.title}</strong> · v{preview.version} · Brouillon</p>
   <p>{preview.parts.map(p=>p.questions.length+" questions / "+p.durationMinutes+" min").join(" · ")}. {changedQuestions.length} question(s), {changedDocs.length} passage(s) modifiés.</p>
   <details open><summary>Contenu de la version proposée</summary>
    {preview.parts.map(p=><article key={p.id}><h4>{p.title}</h4><p>{p.instructions}</p>
    {p.documents.map(d=><div key={d.id}><strong>{d.title}</strong><p>{d.text}</p></div>)}
    {p.questions.map(q=><details key={q.id}><summary>{q.id} · {q.prompt}</summary><ul>{q.options.map(o=><li key={o.id}>{o.id}. {o.text}{q.correctOptionIds.includes(o.id)?" · Correct":""}</li>)}</ul><p>{q.explanation}</p><small>{q.objectiveIds.join(", ")} · {q.evidenceSectionIds.join(", ")}</small></details>)}
    </article>)}
    <h4>Références</h4><ul>{preview.sources.map((s,i)=><li key={i}>{s.title} · {s.reference}<p style={{overflowWrap:"anywhere"}}>{s.url}</p></li>)}</ul>
   </details>
   <p>L’auteur ne pourra pas relire sa propre version. Une fois enregistrée, seule une nouvelle version permettra de la corriger.</p>
   <button type="button" className="secondaryLink" disabled={busy} onClick={()=>setPreview(null)}>Revenir à l’édition</button>
   <button type="button" className="secondaryLink" disabled={busy} onClick={onCancel}>Annuler la nouvelle version</button>
   <button type="button" className="primaryLink" disabled={busy} onClick={()=>void save()}>{busy?"Enregistrement…":"Confirmer la nouvelle version"}</button>
  </div>:<>
   <label>Titre du sujet<input aria-label="Titre du sujet" value={content.title} maxLength={180} onChange={e=>setContent(c=>({...c,title:e.target.value}))}/></label>
   <details><summary>Références de cadrage</summary>
    <label>Référence<select aria-label="Référence" value={sourceIndex} onChange={e=>setSourceIndex(Number(e.target.value))}>{content.sources.map((s,i)=><option key={i} value={i}>{i+1}. {s.title||"Nouvelle référence"}</option>)}</select></label>
    {source&&<>
     <label>Titre de référence<input aria-label="Titre de référence" value={source.title} maxLength={180} onChange={e=>setContent(c=>({...c,sources:c.sources.map((s,i)=>i===sourceIndex?{...s,title:e.target.value}:s)}))}/></label>
     <label>Lien HTTPS<input aria-label="Lien HTTPS" type="url" value={source.url} maxLength={2048} onChange={e=>setContent(c=>({...c,sources:c.sources.map((s,i)=>i===sourceIndex?{...s,url:e.target.value}:s)}))}/></label>
     <label>Référence précise<textarea aria-label="Référence précise" value={source.reference} maxLength={1000} onChange={e=>setContent(c=>({...c,sources:c.sources.map((s,i)=>i===sourceIndex?{...s,reference:e.target.value}:s)}))}/></label>
     <button type="button" className="secondaryLink" disabled={content.sources.length<=4} onClick={()=>{setContent(c=>({...c,sources:c.sources.filter((_,i)=>i!==sourceIndex)}));setSourceIndex(0)}}>Retirer cette référence</button>
    </>}
    <button type="button" className="secondaryLink" disabled={content.sources.length>=12} onClick={()=>{setSourceIndex(content.sources.length);setContent(c=>({...c,sources:[...c.sources,{title:"",url:"",reference:""}]}))}}>Ajouter une référence</button>
   </details>
   <label>Épreuve à modifier<select aria-label="Épreuve à modifier" value={partIndex} onChange={e=>{setPartIndex(Number(e.target.value));setQuestionIndex(0);setDocIndex(0)}}>{content.parts.map((p,i)=><option key={p.id} value={i}>{p.title} · 60 min</option>)}</select></label>
   <label>Titre de l’épreuve<input aria-label="Titre de l’épreuve" maxLength={180} value={part.title} onChange={e=>changePart(p=>({...p,title:e.target.value}))}/></label>
   <label>Consignes<textarea aria-label="Consignes" maxLength={3000} value={part.instructions} onChange={e=>changePart(p=>({...p,instructions:e.target.value}))}/></label>
   {part.documents.length>0&&<details><summary>Dossier de lecture</summary>
    <label>Passage<select aria-label="Passage" value={docIndex} onChange={e=>setDocIndex(Number(e.target.value))}>{part.documents.map((d,i)=><option value={i} key={d.id}>{d.id} · {d.title}</option>)}</select></label>
    {doc&&<><label>Titre du passage<input aria-label="Titre du passage" maxLength={160} value={doc.title} onChange={e=>changePart(p=>({...p,documents:p.documents.map((d,i)=>i===docIndex?{...d,title:e.target.value}:d)}))}/></label>
    <label>Texte du passage<textarea aria-label="Texte du passage" rows={8} maxLength={14000} value={doc.text} onChange={e=>changePart(p=>({...p,documents:p.documents.map((d,i)=>i===docIndex?{...d,text:e.target.value}:d)}))}/></label></>}
   </details>}
   <h3>Question {questionIndex+1}/{part.questions.length}</h3>
   <label>Question à modifier<select aria-label="Question à modifier" value={questionIndex} onChange={e=>setQuestionIndex(Number(e.target.value))}>{part.questions.map((q,i)=><option key={q.id} value={i}>{i+1}. {q.id}</option>)}</select></label>
   <button type="button" className="secondaryLink" disabled={questionIndex===0} onClick={()=>setQuestionIndex(i=>i-1)}>Précédente</button>
   <button type="button" className="secondaryLink" disabled={questionIndex===part.questions.length-1} onClick={()=>setQuestionIndex(i=>i+1)}>Suivante</button>
   <label>Énoncé<textarea aria-label="Énoncé" rows={3} maxLength={3000} value={q.prompt} onChange={e=>changeQuestion(v=>({...v,prompt:e.target.value}))}/></label>
   {q.options.map(o=><label key={o.id}>Option {o.id}<textarea aria-label={"Option "+o.id} rows={2} maxLength={1000} value={o.text} onChange={e=>changeQuestion(v=>({...v,options:v.options.map(a=>a.id===o.id?{...a,text:e.target.value}:a)}))}/></label>)}
   <fieldset><legend>Réponses correctes (1 à 3)</legend>{MOCK_OPTION_IDS.map(o=><label key={o}><input type="checkbox" checked={q.correctOptionIds.includes(o)} onChange={()=>changeQuestion(v=>({...v,correctOptionIds:toggle<MockOptionId>(v.correctOptionIds,o)}))}/> Réponse {o}</label>)}</fieldset>
   <label>Explication<textarea aria-label="Explication" rows={4} maxLength={4000} value={q.explanation} onChange={e=>changeQuestion(v=>({...v,explanation:e.target.value}))}/></label>
   <details><summary>Objectifs associés ({q.objectiveIds.length})</summary>{domains.flatMap(d=>d.chapters).map(c=><details key={c.id}><summary>{c.title}</summary>{c.learningObjectiveIds.map((id,i)=><label key={id}><input type="checkbox" checked={q.objectiveIds.includes(id)} onChange={()=>changeQuestion(v=>({...v,objectiveIds:toggle(v.objectiveIds,id)}))}/> {c.learningObjectives[i]}</label>)}</details>)}</details>
   {part.documents.length>0&&<fieldset><legend>Passages justifiant la réponse</legend>{part.documents.map(d=><label key={d.id}><input type="checkbox" checked={q.evidenceSectionIds.includes(d.id)} onChange={()=>changeQuestion(v=>({...v,evidenceSectionIds:toggle(v.evidenceSectionIds,d.id)}))}/> {d.id} · {d.title}</label>)}</fieldset>}
   <button type="button" className="secondaryLink" onClick={onCancel}>Annuler l’édition</button>
   <button type="button" className="primaryLink" onClick={makePreview}>Prévisualiser la nouvelle version</button>
  </>}
 </section>
}
