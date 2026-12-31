"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { timedPracticeSubjectLabel, type TimedPracticeHistoryPage, type TimedPracticeHistoryDetail } from "@/planning/candidate-timed-practice";
import { TimedPracticeCorrection } from "./timed-practice-correction";

const endpoint="/api/candidate/timed-practice/history";
function formatDate(value:string) {
  return new Intl.DateTimeFormat("fr-FR",{dateStyle:"medium",timeStyle:"short"}).format(new Date(value));
}
export function TimedPracticeHistory({revision,active}: {revision:string;active:boolean}) {
  const router=useRouter();
  const [page,setPage]=useState<TimedPracticeHistoryPage|null>(null);
  const [cursors,setCursors]=useState<(string|null)[]>([null]);
  const [detail,setDetail]=useState<TimedPracticeHistoryDetail|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const requestId=useRef(0);
  const fetchData=useCallback(async<T,>(query:string):Promise<T>=>{
    const response=await fetch(endpoint+query,{cache:"no-store",credentials:"same-origin"});
    if(response.status===401){router.replace("/connexion");throw new Error("Session expirée.");}
    const payload=await response.json();
    if(!response.ok)throw new Error(payload.error?.message??"Historique indisponible.");
    return payload.data as T;
  },[router]);
  const loadPage=useCallback(async(next:(string|null)[])=>{
    const id=++requestId.current;
    setLoading(true);setError("");setDetail(null);
    try {
      const cursor=next[next.length-1];
      const result=await fetchData<TimedPracticeHistoryPage>(cursor?"?cursor="+encodeURIComponent(cursor):"");
      if(id===requestId.current){setPage(result);setCursors(next);}
    }catch(e){if(id===requestId.current)setError(e instanceof Error?e.message:"Historique indisponible.");}
    finally{if(id===requestId.current)setLoading(false);}
  },[fetchData]);
  useEffect(()=>{
    // Reset navigation when a new series is closed; do not keep an old page
    // or a stale correction visible after a scope/revision change.
    setPage(null);setCursors([null]);void loadPage([null]);
    return ()=>{++requestId.current;};
  },[revision,loadPage]);
  async function open(sessionId:string){
    const id=++requestId.current;setLoading(true);setError("");setDetail(null);
    try{
      const data=await fetchData<TimedPracticeHistoryDetail>("?sessionId="+encodeURIComponent(sessionId));
      if(id===requestId.current)setDetail(data);
    }catch(e){if(id===requestId.current)setError(e instanceof Error?e.message:"Correction indisponible.");}
    finally{if(id===requestId.current)setLoading(false);}
  }
  return <section className="qcmCard objectiveDiagnostic" id="historique" aria-label="Historique des entraînements">
    <p className="eyebrow">MES RÉSULTATS</p><h2>Historique des séries</h2>
    <p>Les séries clôturées de ta préparation active, de la plus récente à la plus ancienne. Les scores sont pédagogiques et restent séparés de ton programme.</p>
    {active&&<p><a className="primaryLink" href="#serie">Reprendre ma série en cours</a></p>}
    {error&&<div role="alert" className="authError">{error} <button type="button" className="secondaryLink" disabled={loading} onClick={()=>void loadPage(cursors)}>Réessayer</button></div>}
    {loading&&<p role="status">Chargement de l'historique…</p>}
    {page&&!detail&&<>
      {page.entries.length===0&&!loading?<p>Aucune série terminée pour cette préparation.</p>:<ul className="homeSessions">
        {page.entries.map(entry=><li key={entry.sessionId}>
          <div><strong>{timedPracticeSubjectLabel(entry.track,entry.subject)}</strong>
            <small>{formatDate(entry.finalizedAt)} · {entry.status==="expired"?"Temps écoulé":"Remise"}</small>
            <small>{entry.scorePercent===null?"Non noté":entry.scorePercent+"%"} · {entry.correctAnswers}/{entry.scoredQuestions} bonnes réponses</small>
            {entry.invalidatedQuestions>0&&<small>{entry.invalidatedQuestions} neutralisée(s)</small>}
          </div>
          <button type="button" className="secondaryLink" aria-label={"Voir la correction du "+formatDate(entry.finalizedAt)+" — "+timedPracticeSubjectLabel(entry.track,entry.subject)} disabled={loading} onClick={()=>void open(entry.sessionId)}>Voir la correction</button>
        </li>)}
      </ul>}
      <div className="assessmentActions">
        <button type="button" className="secondaryLink" disabled={loading||cursors.length===1} onClick={()=>void loadPage(cursors.slice(0,-1))}>Page précédente</button>
        <span>Page {cursors.length}</span>
        <button type="button" className="secondaryLink" disabled={loading||!page.nextCursor} onClick={()=>page.nextCursor&&void loadPage([...cursors,page.nextCursor])}>Page suivante</button>
      </div>
    </>}
    {detail&&<div className="qcmCard" aria-label="Correction d'une série précédente">
      <button type="button" className="secondaryLink" onClick={()=>setDetail(null)}>Retour à l'historique</button>
      <h3>{timedPracticeSubjectLabel(detail.entry.track,detail.entry.subject)} · {formatDate(detail.entry.finalizedAt)}</h3>
      <TimedPracticeCorrection result={detail.result}/>
    </div>}
  </section>;
}
