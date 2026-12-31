"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {ContentReportButton} from "../components/content-report-button";
import {BETA_NOTICE} from "@/planning/content-beta";
import { ContentSources } from "../components/content-sources";
import {useRouter} from "next/navigation";
import type {FullMockWorkspace,FullMockSessionView,FullMockSubjectCard,FullMockSummary} from "@/planning/full-mock-session";
import type {FullMockAction} from "@/auth/neon-candidate-full-mock-repository";
import type {FullMockPartId,MockOptionId} from "@/planning/full-mock-subject";
import {fullMockPartAllowed,fullMockPartLabel,fullMockSpecialty} from "@/planning/full-mock-format";
import {displayedMockRemaining,formatMockRemaining,mockPlayerProgress,toggledMockChoice,type FullMockClockAnchor} from "@/planning/full-mock-player";


const partLabel=fullMockPartLabel;
const date=(v:string)=>new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium",timeStyle:"short"}).format(new Date(v));
type StartChoice={subject:FullMockSubjectCard;part:FullMockSubjectCard["parts"][number]};
const stateLabel=(s:FullMockSummary)=>s.status==="expired"?"Temps écoulé":"Épreuve remise";

function FullMockCorrection({outcome,provisional}:{outcome:NonNullable<FullMockWorkspace["result"]>;provisional:boolean}){
 const {session,correction}=outcome;
 return <section className="qcmCard objectiveDiagnostic" id="correction">
  <p className="eyebrow">CORRECTION PÉDAGOGIQUE{provisional?" · PROVISOIRE":""}</p><h2>{session.subjectTitle} · {partLabel(session.partId)}</h2>
  <div className="diagnosticReadinessSummary"><strong>{correction.percentage}%</strong>
   <span>{correction.points}/{correction.total} réponses exactement correctes · {correction.items.filter(q=>q.selectedOptionIds.length===0).length} sans réponse</span>
   <small>{stateLabel(session)} · version {session.version} · {date(session.finishedAt)}</small>
  </div>
  <p>Un point uniquement si toutes les propositions correctes, et aucune incorrecte, ont été cochées. Aucun malus ; les réponses incomplètes ou vides valent zéro. Ce pourcentage n'est pas une note officielle ni une estimation d'admissibilité.{provisional?" Le corrigé est provisoire et non relu par un expert.":""}</p>
  {correction.items.map((q,i)=><details className="fullMockResultQuestion" key={q.id}>
   <summary>Question {i+1} · {q.points===1?"Correcte":q.selectedOptionIds.length?"Incorrecte":"Sans réponse"} · {q.points}/1</summary>
   <p className="fullMockText"><strong>{q.prompt}</strong></p>
   <p>Ton choix : {q.selectedOptionIds.join(", ")||"Aucun"}</p><p>Réponse attendue : {q.correctOptionIds.join(", ")}</p>
   <ul>{q.options.map(o=><li key={o.id}>{o.id}. {o.text}{q.correctOptionIds.includes(o.id)?" · Correct":""}{q.selectedOptionIds.includes(o.id)?" · Ton choix":""}</li>)}</ul>
   <p className="fullMockText">{q.explanation}</p>
   <ContentSources sources={outcome.sources} label="Références du sujet (voir le corrigé pour la référence précise)"/>
   <ContentReportButton key={session.id+":"+q.id} target={{kind:provisional?"beta-mock-question":"mock-question",sessionId:session.id,questionId:q.id}}/>
  </details>)}
 </section>;
}

export function CandidateFullMock({preferredPart,provisional=false}:{preferredPart?:FullMockPartId;provisional?:boolean}){
 const endpoint=provisional?"/api/candidate/beta-mock":"/api/candidate/full-mock";
 const router=useRouter();
 const [workspace,setWorkspace]=useState<FullMockWorkspace|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [remaining,setRemaining]=useState(0),[index,setIndex]=useState(0);
 const [filter,setFilter]=useState<FullMockPartId|"all">(preferredPart??"all");
 const [confirmStart,setConfirmStart]=useState<StartChoice|null>(null),[confirmEnd,setConfirmEnd]=useState(false);
 const inFlight=useRef(false),asOf=useRef<FullMockClockAnchor>({receivedAt:0,seconds:0}),currentId=useRef<string|null>(null),lastAutoRefresh=useRef(0);
 const current=workspace?.current,active=!!current;
 const refresh=useCallback(async(action?:FullMockAction)=>{
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);setError("");setNotice("");
  try{
   const response=await fetch(endpoint,{cache:"no-store",credentials:"same-origin",...(action?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(action)}:{})});
   if(response.status===401){router.replace("/connexion");return}
   const payload=await response.json();if(!response.ok)throw new Error(payload.error?.message??"Le serveur n’a pas confirmé la demande.");
   const next=payload.data as FullMockWorkspace;
   if((next.provisional===true)!==provisional)throw new Error("Mode de préparation incohérent. Actualise la page.");
   if((next.current?.id??null)!==currentId.current){
    currentId.current=next.current?.id??null;setIndex(next.current?mockPlayerProgress(next.current).firstUnanswered:0);setConfirmEnd(false);
   }
   setWorkspace(next);asOf.current={receivedAt:performance.now(),seconds:next.current?.remainingSeconds??0};setRemaining(asOf.current.seconds);
   if(action?.action==="answer"){
    if(next.current?.id===action.sessionId){
     const saved=next.current.answers[action.questionId]??[];
     if(saved.length===action.selectedOptionIds.length&&saved.every(v=>action.selectedOptionIds.includes(v)))setNotice(saved.length?"Réponse enregistrée.":"Réponse effacée.");
     else setError("La sélection a changé sur un autre appareil. Actualise avant de continuer.");
    }else setNotice("Épreuve clôturée. Les choix enregistrés avant l’échéance ont été conservés.");
   }
   if(action?.action==="start")setNotice("Épreuve démarrée. Le temps continue même si tu quittes la page.");
   if(action?.action==="submit")setNotice("Épreuve clôturée. Ta correction est disponible.");
   setConfirmStart(null);setConfirmEnd(false);
  }catch(e){
   setConfirmStart(null);setConfirmEnd(false);
   setError((e instanceof Error?e.message:"Connexion interrompue.")+(action?" Actualise pour vérifier l’état enregistré avant de réessayer.":""));
  }finally{inFlight.current=false;setBusy(false)}
 },[router,endpoint,provisional]);
 useEffect(()=>{void refresh()},[refresh]);
 useEffect(()=>{
  if(!active)return;
  const tick=()=>{
   const now=performance.now(),seconds=displayedMockRemaining(asOf.current,now);
   setRemaining(seconds);
   if(seconds===0&&!inFlight.current&&!error&&now-lastAutoRefresh.current>=1500){lastAutoRefresh.current=now;void refresh();}
  };
  const timer=window.setInterval(tick,400);
  const visible=()=>{if(!document.hidden&&!inFlight.current)void refresh()};
  document.addEventListener("visibilitychange",visible);
  return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",visible)};
 },[active,error,refresh]);
 const locked=busy||!!error||remaining===0||confirmEnd;
 const selection=filter==="all"||!workspace||fullMockPartAllowed(workspace.track,filter)?filter:"all";
 return <main className="qcmShell fullMockShell">
  <header className="authTop"><Link className="brand" href="/">CAPORAL<span>SPP</span></Link><Link href={provisional?"/candidat/contenus-provisoires":"/candidat/examens"} className="backLink">{provisional?"Retour aux contenus bêta":"Retour aux examens"}</Link></header>
  <section className="qcmCard objectiveDiagnostic">
   <p className="eyebrow">{provisional?"BÊTA · SUJETS EN COURS DE RELECTURE":"ADMISSIBILITÉ · SUJETS ORIGINAUX"}</p><h1>{provisional?"Sujets blancs provisoires":"Sujets blancs complets"}</h1>
   {provisional&&<div className="candidateProgramWarnings"><strong>Non validé par un expert.</strong><p>{BETA_NOTICE}</p></div>}
   <p>Deux épreuves indépendantes de 60 minutes. Réponds directement dans l’application, avec éventuellement plusieurs choix corrects. Les sujets originaux ne sont ni des annales officielles ni les séries courtes de 15 minutes.</p>
   <p>{provisional?"Les sujets bêta sont des versions originales explicitement diffusées avant relecture. Le chronomètre et le résultat sont séparés des sujets validés. Aucune modification du diagnostic, de la maîtrise ni du programme.":"Les sujets sont disponibles uniquement après validation éditoriale et publication. Le résultat est pédagogique, sans effet automatique sur ton programme."}</p>
   <div className="fullMockLinks"><Link className="secondaryLink" href={provisional?"/candidat/sujets-blancs":"/candidat/contenus-provisoires/sujets-blancs"}>{provisional?"Sujets validés":"Sujets blancs provisoires (bêta)"}</Link><Link className="secondaryLink" href="/candidat/annales">Annales officielles</Link><Link className="secondaryLink" href="/candidat/examens#serie">Séries de 15 min</Link></div>
   {error&&<div role="alert" className="authError">{error} <button type="button" className="secondaryLink" disabled={busy} onClick={()=>void refresh()}>Actualiser</button></div>}
   {notice&&<p role="status">{notice}</p>}
   {busy&&<p role="status">{workspace?"Synchronisation…":"Chargement…"}</p>}
   {!workspace&&!busy&&!error&&<p role="status">Chargement…</p>}
  </section>
  {current&&workspace&&<ActiveMock
   session={current} provisional={provisional} remaining={remaining} index={index} setIndex={setIndex} locked={locked} busy={busy} error={!!error} confirmEnd={confirmEnd} setConfirmEnd={setConfirmEnd}
   answer={(questionId,selectedOptionIds)=>void refresh({action:"answer",preparationId:workspace.preparationId,sessionId:current.id,questionId,selectedOptionIds})}
   submit={()=>void refresh({action:"submit",preparationId:workspace.preparationId,sessionId:current.id})}/>}
  {!current&&workspace?.result&&<FullMockCorrection outcome={workspace.result} provisional={provisional}/>}
  {!active&&workspace&&<section className="qcmCard objectiveDiagnostic">
   <h2>Choisir un sujet · {workspace.track==="external-classic"?"voie classique":"voie SPV"}</h2>
   {workspace.subjects.length===0?<><p><strong>{provisional?"Aucun sujet blanc provisoire diffusé pour ta voie.":"Aucun sujet blanc original publié pour ta voie pour le moment."}</strong></p><p>Tu peux t’entraîner sur les annales officielles ou les séries courtes en attendant.</p><div className="fullMockLinks"><Link className="primaryLink" href="/candidat/annales">Ouvrir les annales</Link><Link className="secondaryLink" href="/candidat/examens#serie">Faire une série courte</Link></div></>:<>
    {<label>Épreuve<select aria-label="Épreuve des sujets blancs" value={selection} disabled={busy||!!confirmStart} onChange={e=>setFilter(e.target.value as FullMockPartId|"all")}><option value="all">Les deux épreuves</option><option value="text-document-qcm">Compréhension documentaire</option><option value={fullMockSpecialty(workspace.track)}>{fullMockPartLabel(fullMockSpecialty(workspace.track))}</option></select></label>}
    {confirmStart&&<div className="candidateProgramWarnings" role="group" aria-label="Confirmation du démarrage">
     <strong>{confirmStart.subject.title} · {confirmStart.part.title}</strong><p>{confirmStart.part.questionCount} questions · 60 minutes. Le chrono démarre après confirmation et continue même si tu fermes la page. Tu peux modifier tes choix jusqu’à la remise ou à l’échéance.</p>
     <div className="assessmentActions"><button type="button" className="primaryLink" disabled={busy||!!error} onClick={()=>void refresh({action:"start",preparationId:workspace.preparationId,subjectId:confirmStart.subject.id,version:confirmStart.subject.version,partId:confirmStart.part.id})}>Démarrer 60 minutes</button><button type="button" className="secondaryLink" disabled={busy} onClick={()=>setConfirmStart(null)}>Annuler</button></div>
    </div>}
    {workspace.subjects.map(subject=><article className="qcmCard objectiveDiagnostic" key={subject.id+":"+subject.version}>
     <h3>{subject.title} · v{subject.version}{provisional?" · Provisoire":""}</h3>
     <ul className="weeklySuggestions">{subject.parts.filter(p=>selection==="all"||p.id===selection).map(part=><li key={part.id}><strong>{part.title}</strong><p>{part.questionCount} questions · 60 min</p><button type="button" className="primaryLink" disabled={busy||!!error||!!confirmStart} onClick={()=>setConfirmStart({subject,part})}>Préparer l’épreuve</button></li>)}</ul>
    </article>)}
   </>}
  </section>}
  {workspace&&<section className="qcmCard objectiveDiagnostic" id="historique">
   <h2>Historique {provisional?"bêta ":""}· 20 dernières épreuves</h2>
   {workspace.recent.length===0?<p>Aucune épreuve originale clôturée.</p>:<ul className="homeSessions">{workspace.recent.map(s=><li className="fullMockHistory" key={s.id}><div><strong>{s.subjectTitle} · {partLabel(s.partId)}</strong><small>v{s.version} · {date(s.finishedAt)} · {stateLabel(s)}</small><span>{s.points}/{s.total} · {s.percentage}% pédagogique</span></div><button type="button" className="secondaryLink" disabled={busy||active||!!error||!!confirmStart} onClick={()=>void refresh({action:"result",preparationId:workspace.preparationId,sessionId:s.id})}>Voir la correction</button></li>)}</ul>}
   {active&&<p>Les corrections de l’historique sont masquées tant qu’une épreuve est en cours.</p>}
   {provisional?<p>Résultats d’entraînement provisoires, sans validation automatique du programme.</p>:<Link href="/candidat/programme" className="secondaryLink">Renseigner mon programme manuellement</Link>}
  </section>}
 </main>;
}

function ActiveMock({session,provisional,remaining,index,setIndex,locked,busy,error,confirmEnd,setConfirmEnd,answer,submit}:{
 session:FullMockSessionView;provisional:boolean;remaining:number;index:number;setIndex:(i:number)=>void;locked:boolean;busy:boolean;error:boolean;confirmEnd:boolean;setConfirmEnd:(v:boolean)=>void;answer:(id:string,choices:MockOptionId[])=>void;submit:()=>void;
}){
 const questions=session.part.questions,position=Math.min(index,questions.length-1),q=questions[position],progress=mockPlayerProgress(session),selected=session.answers[q.id]??[];
 return <section className="qcmCard objectiveDiagnostic" id="epreuve">
   <p className="eyebrow">ÉPREUVE EN COURS{provisional?" · BÊTA NON VALIDÉE":""} · v{session.version}</p><h2>{session.subjectTitle} · {session.part.title}</h2>
   <div className="fullMockTimer">
    <strong role="timer" aria-label="Temps restant">{formatMockRemaining(remaining)}</strong><small>Le temps continue même si tu quittes la page.</small>
    <progress aria-label="Temps écoulé" value={3600-remaining} max={3600}/>
   </div>
   <div className="assessmentProgress"><strong>{progress.answered}/{questions.length} questions répondues · {progress.unanswered} sans réponse</strong><progress aria-label="Questions répondues" value={progress.answered} max={questions.length}/></div>
   <p className="fullMockText">{session.part.instructions}</p>
   {session.part.documents.length>0&&<details className="fullMockDossier" open><summary>Dossier de lecture</summary>{session.part.documents.map(d=><article key={d.id}><h3>{d.title}</h3><p className="fullMockText">{d.text}</p></article>)}</details>}
   <h3>Question {position+1}/{questions.length}</h3><p className="fullMockText">{q.prompt}</p><ContentReportButton key={session.id+":"+q.id} target={{kind:provisional?"beta-mock-question":"mock-question",sessionId:session.id,questionId:q.id}}/>
   <small>Sélectionne toutes les propositions exactes. Chaque choix est enregistré sur le serveur.</small>
   <div className="qcmOptions fullMockOptions" role="group" aria-label="Choisir les réponses">
    {q.options.map(o=><button type="button" key={o.id} aria-pressed={selected.includes(o.id)} className={"qcmOption"+(selected.includes(o.id)?" selected":"")} disabled={locked} onClick={()=>answer(q.id,toggledMockChoice(selected,o.id))}><span>{o.id}</span>{o.text}{selected.includes(o.id)&&<strong className="fullMockCheck" aria-hidden="true">✓</strong>}</button>)}
   </div>
   <button type="button" className="secondaryLink" disabled={locked||selected.length===0} onClick={()=>answer(q.id,[])}>Effacer mes choix</button>
   <div className="assessmentActions">
    <button type="button" className="secondaryLink" disabled={busy||confirmEnd||position===0} onClick={()=>setIndex(position-1)}>Précédente</button>
    <button type="button" className="secondaryLink" disabled={busy||confirmEnd||position===questions.length-1} onClick={()=>setIndex(position+1)}>Suivante</button>
   </div>
   <nav className="fullMockQuestionNav" aria-label="Naviguer entre les questions">
    {questions.map((v,i)=>{const done=(session.answers[v.id]?.length??0)>0;return <button key={v.id} type="button" className={done?"answered":""} aria-current={position===i?"step":undefined} aria-label={`Question ${i+1}, ${done?"répondue":"non répondue"}`} disabled={busy||confirmEnd} onClick={()=>setIndex(i)}>{i+1}{done?" ✓":""}</button>})}
   </nav>
   {remaining===0?<p role="status">Temps écoulé. Récupération du résultat enregistré par le serveur…</p>:confirmEnd?
    <div className="candidateProgramWarnings" role="group" aria-label="Confirmation de la remise"><strong>Remettre définitivement cette épreuve ?</strong><p>{progress.unanswered} question(s) sans réponse. Tu ne pourras plus modifier tes choix.</p><div className="assessmentActions"><button className="primaryLink" type="button" disabled={busy||error} onClick={submit}>Confirmer la remise</button><button className="secondaryLink" type="button" disabled={busy} onClick={()=>setConfirmEnd(false)}>Continuer l’épreuve</button></div></div>:
    <button className="primaryLink" type="button" disabled={locked} onClick={()=>setConfirmEnd(true)}>Remettre mon épreuve</button>}
 </section>;
}
