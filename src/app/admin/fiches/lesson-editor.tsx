"use client";
import {useState} from "react";
import {findLessonChapter,validateLessonDraft,validateLessonAuthorDates,type LessonContent,type LessonEditorial,type LessonSource} from "@/planning/lessons";
import type {ExamTrack} from "@/planning/types";
import type {LessonMutation} from "@/auth/neon-lesson-repository";
import {LessonContentView} from "../../candidat/apprendre/lesson-content";

type CreateAction=Extract<LessonMutation,{action:"create-version"}>;
const blankExercise=()=>({text:"",question:"",answer:"",reasoning:""});
const blankSource=():LessonSource=>({title:"",url:"",reference:"",verifiedAt:""});
function today(){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Paris",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
 const part=(type:string)=>parts.find(p=>p.type===type)?.value;return [part("year"),part("month"),part("day")].join("-");
}
function emptyContent(title:string,objectiveIds:string[]):LessonContent{
 return {title,level:"foundation",objectiveIds,summary:"",methods:[""],example:blankExercise(),exercise:blankExercise(),sources:[blankSource()],verifiedAt:""};
}
export function LessonEditor({track,chapterId,base,busy,onCancel,onSave}:{
 track:ExamTrack;chapterId:string;base:LessonEditorial|null;busy:boolean;onCancel:()=>void;onSave:(action:CreateAction)=>Promise<void>;
}){
 const scope=findLessonChapter(track,chapterId)!;
 const [content,setContent]=useState<LessonContent>(()=>base?structuredClone(base.content):emptyContent(scope.chapter.title,scope.chapter.learningObjectiveIds));
 const [methods,setMethods]=useState(()=>content.methods.join("\n"));
 const [localError,setLocalError]=useState("");
 const [preview,setPreview]=useState<LessonContent|null>(null);
 const maxDate=today(),nextNumber=(base?.version??0)+1;
 const update=<K extends keyof LessonContent>(key:K,value:LessonContent[K])=>{setContent(previous=>({...previous,[key]:value}));setPreview(null);setLocalError("")};
 function exerciseField(section:"example"|"exercise",field:keyof LessonContent["example"],value:string){
   setContent(previous=>({...previous,[section]:{...previous[section],[field]:value}}));setPreview(null);setLocalError("");
 }
 function sourceField(i:number,field:keyof LessonSource,value:string){
   setContent(previous=>({...previous,sources:previous.sources.map((s,index)=>index===i?{...s,[field]:value}:s)}));setPreview(null);setLocalError("");
 }
 function preparePreview(){
   try{
    const next=validateLessonDraft({track,domainId:scope.domain.id,chapterId,version:nextNumber,content:{...content,methods:methods.split("\n").map(v=>v.trim()).filter(Boolean)}});
    validateLessonAuthorDates(next.content,maxDate);
    setPreview(next.content);setLocalError("");
   }catch(e){setLocalError(e instanceof Error&&e.message.startsWith("Les dates")?e.message:"Renseigne tous les champs, sélectionne les objectifs et indique au moins une source HTTPS avec ses dates de vérification.");}
 }
 function field(section:"example"|"exercise",name:keyof LessonContent["example"],label:string){
  return <label key={name}>{label}<textarea aria-label={(section==="example"?"Exemple – ":"Exercice – ")+label} required maxLength={4000} rows={3}
    value={content[section][name]} onChange={event=>exerciseField(section,name,event.target.value)} disabled={busy}/></label>;
 }
 return <div className="qcmCard objectiveDiagnostic">
  <p className="eyebrow">RÉDACTION · BROUILLON V{nextNumber}</p>
  <h2>{base?"Corriger la fiche dans une nouvelle version":"Créer la première fiche"}</h2>
  <p>{scope.chapter.title} · {track==="external-classic"?"Voie classique":"Voie SPV"}</p>
  <p>La version précédente et toute fiche publiée restent inchangées. Ce nouveau brouillon devra être relu par un autre compte autorisé avant toute publication.</p>
  {localError&&<p role="alert" className="authError">{localError}</p>}
  {preview?<>
    <h3>Aperçu du nouveau brouillon</h3>
    <LessonContentView content={preview}/>
    <div className="candidateProgramWarnings"><p>Confirmer l'enregistrement de la version {nextNumber} ? Aucune validation et aucune publication ne seront enregistrées.</p>
      <div className="assessmentActions">
        <button type="button" className="primaryLink" disabled={busy} onClick={()=>void onSave({action:"create-version",track,domainId:scope.domain.id,chapterId,expectedBaseId:base?.id??null,content:preview})}>{busy?"Enregistrement…":"Confirmer le brouillon"}</button>
        <button type="button" className="secondaryLink" disabled={busy} onClick={()=>setPreview(null)}>Revenir au formulaire</button>
        <button type="button" className="secondaryLink" disabled={busy} onClick={onCancel}>Annuler la rédaction</button>
      </div>
    </div>
  </>:<form className="authForm lessonEditorForm" onSubmit={event=>{event.preventDefault();preparePreview()}}>
    <label>Titre<input required maxLength={200} value={content.title} onChange={event=>update("title",event.target.value)} disabled={busy}/></label>
    <label>Niveau<select aria-label="Niveau" value={content.level} onChange={event=>update("level",event.target.value as LessonContent["level"])} disabled={busy}><option value="foundation">Fondamentaux</option><option value="intermediate">Intermédiaire</option></select></label>
    <fieldset><legend>Objectifs du chapitre</legend>{scope.chapter.learningObjectiveIds.map((id,i)=><label className="onboardingChoice" key={id}><input type="checkbox" checked={content.objectiveIds.includes(id)} disabled={busy} onChange={event=>update("objectiveIds",event.target.checked?[...content.objectiveIds,id]:content.objectiveIds.filter(x=>x!==id))}/>{scope.chapter.learningObjectives[i]}</label>)}</fieldset>
    <label>Résumé<textarea required maxLength={4000} rows={4} value={content.summary} onChange={event=>update("summary",event.target.value)} disabled={busy}/></label>
    <label>Méthode (une étape par ligne, 12 maximum)<textarea required maxLength={24000} rows={6} value={methods} onChange={event=>{setMethods(event.target.value);setPreview(null);setLocalError("")}} disabled={busy}/></label>
    <fieldset><legend>Exemple raisonné</legend>{field("example","text","Énoncé")}{field("example","question","Question")}{field("example","answer","Réponse")}{field("example","reasoning","Explication")}</fieldset>
    <fieldset><legend>Exercice corrigé</legend>{field("exercise","text","Énoncé")}{field("exercise","question","Question")}{field("exercise","answer","Réponse")}{field("exercise","reasoning","Explication")}</fieldset>
    <fieldset><legend>Sources vérifiées</legend>
     {content.sources.map((s,i)=><fieldset key={i}><legend>Source {i+1}</legend>
      <label>Titre de la source<input required aria-label={"Source "+(i+1)+" – Titre"} maxLength={300} value={s.title} onChange={e=>sourceField(i,"title",e.target.value)} disabled={busy}/></label>
      <label>Lien HTTPS<input type="url" required aria-label={"Source "+(i+1)+" – Lien HTTPS"} maxLength={1000} value={s.url} onChange={e=>sourceField(i,"url",e.target.value)} disabled={busy}/></label>
      <label>Référence précise<input required aria-label={"Source "+(i+1)+" – Référence"} maxLength={500} value={s.reference} onChange={e=>sourceField(i,"reference",e.target.value)} disabled={busy}/></label>
      <label>Date de vérification<input type="date" required aria-label={"Source "+(i+1)+" – Date de vérification"} max={maxDate} value={s.verifiedAt} onChange={e=>sourceField(i,"verifiedAt",e.target.value)} disabled={busy}/></label>
      <button type="button" className="secondaryLink" disabled={busy||content.sources.length===1} onClick={()=>update("sources",content.sources.filter((_,idx)=>idx!==i))}>Retirer cette source</button>
     </fieldset>)}
     <button type="button" className="secondaryLink" disabled={busy||content.sources.length>=10} onClick={()=>update("sources",[...content.sources,blankSource()])}>Ajouter une source</button>
    </fieldset>
    <label>Date de vérification de la fiche<input type="date" required max={maxDate} value={content.verifiedAt} onChange={e=>update("verifiedAt",e.target.value)} disabled={busy}/></label>
    <div className="assessmentActions"><button type="submit" className="primaryLink" disabled={busy}>Vérifier et prévisualiser</button><button type="button" className="secondaryLink" disabled={busy} onClick={onCancel}>Annuler la rédaction</button></div>
  </form>}
 </div>;
}
