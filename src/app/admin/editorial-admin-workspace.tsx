"use client";

import Link from "next/link";
import type { buildEditorialCoverage } from "@/planning/editorial-coverage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Role = "candidate" | "editor" | "expert_validator" | "admin";
type QuestionStatus = "draft" | "source-check" | "pedagogical-review" | "expert-validation" | "published" | "update-needed" | "suspended" | "archived";
type QuestionRow = {
  id: string; track: string; domainId: string; chapterId: string; objectiveId:string;
  domainLabel:string; chapterLabel:string; objectiveLabel:string; promptPreview:string; objectiveUnpublished:boolean;
  status: QuestionStatus; currentVersion: number; updatedAt: string;
};
type QuestionDetail = {
  question: {
    id: string; track: string; domainId: string; chapterId: string;
    status: QuestionStatus; currentVersion: number;
    versions: Array<{
      version: number; prompt: string; options: Array<{id:string;text:string}>;
      correctOptionId: string; explanation: string; difficulty: number;
      estimatedSeconds: number; sources: Array<{
        id:string; type:string; title:string; issuer:string; reference:string;
        url?:string; publishedAt?:string; verifiedAt:string; licenseNote?:string;
      }>;
    }>;
    reviews: Array<{stage:string;decision:string;reviewerId:string;reviewedAt:string;comment?:string}>;
  };
  domainLabel: string; chapterLabel: string; requiresExpertValidation: boolean;
};
type Report = {
  id:string; questionId:string; questionVersion:number; questionPromptSnapshot:string;
  category:string; description:string; suggestedAnswer?:string; status:"open"|"in-review"|"resolved";
  submittedAt:string; decision?:string; adminComment?:string;
};
type ApiError = {error?:{message?:string;code?:string}};
const statusLabels: Record<QuestionStatus,string> = {
  draft:"Brouillon", "source-check":"Sources à vérifier", "pedagogical-review":"Relecture pédagogique",
  "expert-validation":"Validation experte", published:"Publié", "update-needed":"À corriger",
  suspended:"Suspendu", archived:"Archivé"
};
const stageLabels: Record<string,string> = {source:"Sources",pedagogical:"Pédagogie",expert:"Expertise"};
const trackLabels: Record<string,string> = {"external-classic":"Concours externe classique","external-spv":"Concours externe réservé aux SPV"};

async function readJson<T>(response: Response): Promise<T> {
  const payload = await response.json() as T & ApiError;
  if (!response.ok) throw new Error(payload.error?.message ?? "Une erreur est survenue.");
  return payload;
}

const buttonStyle: React.CSSProperties = {
  border: "1px solid #ded9cc", borderRadius: 999, padding: "9px 13px",
  background: "#fffef8", color: "#292a26", fontWeight: 700, fontSize: 12, cursor: "pointer"
};
const filterStyle:React.CSSProperties={display:"block",width:"100%",padding:8,marginTop:5,borderRadius:8,border:"1px solid #ded9cc"};
const panelStyle: React.CSSProperties = {
  border: "1px solid #e6e1d6", borderRadius: 16, background: "#fff", padding: 18
};

export function EditorialAdminWorkspace() {
  const [roles,setRoles] = useState<Role[]>([]);
  const [accessLoaded,setAccessLoaded] = useState(false);
  const [accessError,setAccessError] = useState("");
  const [questions,setQuestions] = useState<QuestionRow[]>([]);
  const [reports,setReports] = useState<Report[]>([]);
  const [questionTotal,setQuestionTotal] = useState(0);
  const [coverage,setCoverage] = useState<ReturnType<typeof buildEditorialCoverage>>([]);
  const [reportTotal,setReportTotal] = useState(0);
  const [questionOffset,setQuestionOffset] = useState(0);
  const [reportOffset,setReportOffset] = useState(0);
  const [reportStatus,setReportStatus] = useState("all");
  const [status,setStatus] = useState("all");
  const [track,setTrack] = useState("all");
  const [domainId,setDomainId] = useState("");
  const [chapterId,setChapterId] = useState("");
  const [objectiveId,setObjectiveId] = useState("");
  const [order,setOrder] = useState("coverage");
  const [unpublishedOnly,setUnpublishedOnly] = useState(false);
  const [queueLoading,setQueueLoading] = useState(false);
  const queueRequest=useRef(0);
  const detailRequest=useRef(0);
  const [selectedId,setSelectedId] = useState("");
  const [detail,setDetail] = useState<QuestionDetail|null>(null);
  const [loading,setLoading] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [comment,setComment] = useState("");
  const [reportDecision,setReportDecision] = useState("confirmed-no-change");
  const [reportComment,setReportComment] = useState("");
  const [correctionReportId,setCorrectionReportId] = useState("");
  const [correctedPrompt,setCorrectedPrompt] = useState("");
  const [correctedOptions,setCorrectedOptions] = useState<string[]>([]);
  const [correctedAnswerId,setCorrectedAnswerId] = useState("");
  const [correctedExplanation,setCorrectedExplanation] = useState("");
  const [correctedDifficulty,setCorrectedDifficulty] = useState("1");
  const [correctedSeconds,setCorrectedSeconds] = useState("30");

  const canRead = roles.some(role => role !== "candidate");
  const isAdmin = roles.includes("admin");
  const canEdit = roles.includes("editor") || isAdmin;
  const canExpert = roles.includes("expert_validator") || isAdmin;

  const loadQueues = useCallback(async () => {
    const requestId=++queueRequest.current;
    setQueueLoading(true);
    const params = new URLSearchParams({order,unpublishedOnly:String(unpublishedOnly),limit:"50",offset:String(questionOffset)});
    if (status !== "all") params.set("status",status);
    if (track !== "all") params.set("track",track);
    if(domainId)params.set("domainId",domainId);
    if(chapterId)params.set("chapterId",chapterId);
    if(objectiveId)params.set("objectiveId",objectiveId);
    try{
      const [questionPayload,reportPayload] = await Promise.all([
        fetch("/api/admin/questions?"+params.toString(),{cache:"no-store"}).then(readJson<{data:{items:QuestionRow[];total:number;coverage:ReturnType<typeof buildEditorialCoverage>}}>),
        fetch("/api/admin/question-reports?"+new URLSearchParams({limit:"50",offset:String(reportOffset),...(reportStatus!=="all"?{status:reportStatus}:{})}).toString(),{cache:"no-store"}).then(readJson<{data:{items:Report[];total:number}}>)
      ]);
      if(requestId!==queueRequest.current)return;
      setQuestions(questionPayload.data.items);
      setQuestionTotal(questionPayload.data.total);
      setCoverage(questionPayload.data.coverage??[]);
      setReports(reportPayload.data.items);
      setReportTotal(reportPayload.data.total);
      // The selected question stays open after a review even if its status
      // changes and it leaves the filtered queue.
      if(questionOffset>0&&questionPayload.data.items.length===0)
        setQuestionOffset(Math.max(0,Math.floor(Math.max(0,questionPayload.data.total-1)/50)*50));
    }catch(caught){
      if(requestId===queueRequest.current)setError(caught instanceof Error?caught.message:"Impossible de charger les files.");
    }finally{
      if(requestId===queueRequest.current)setQueueLoading(false);
    }
  },[status,track,domainId,chapterId,objectiveId,order,unpublishedOnly,questionOffset,reportOffset,reportStatus]);

  function clearSelection(){
    ++detailRequest.current;
    setSelectedId("");setDetail(null);setLoading(false);setComment("");setCorrectionReportId("");
  }
  function changeFilters(input:{track?:string;domainId?:string;chapterId?:string;objectiveId?:string;status?:string;order?:string;unpublishedOnly?:boolean}){
    if(busy)return;
    ++queueRequest.current;
    setQuestions([]);setQuestionTotal(0);setQueueLoading(true);clearSelection();
    setQuestionOffset(0);setError("");setNotice("");
    if(input.track!==undefined){setTrack(input.track);setDomainId(input.domainId??"");setChapterId(input.chapterId??"");setObjectiveId(input.objectiveId??"");}
    else if(input.domainId!==undefined){setDomainId(input.domainId);setChapterId(input.chapterId??"");setObjectiveId(input.objectiveId??"");}
    else if(input.chapterId!==undefined){setChapterId(input.chapterId);setObjectiveId(input.objectiveId??"");}
    else if(input.objectiveId!==undefined)setObjectiveId(input.objectiveId);
    if(input.status!==undefined)setStatus(input.status);
    if(input.order!==undefined)setOrder(input.order);
    if(input.unpublishedOnly!==undefined)setUnpublishedOnly(input.unpublishedOnly);
  }
  function browseCoverage(nextTrack:string,nextDomain="",nextChapter="",nextObjective=""){
    if(nextTrack!==track||nextDomain!==domainId||nextChapter!==chapterId||nextObjective!==objectiveId||status!=="all"||unpublishedOnly)
      changeFilters({track:nextTrack,domainId:nextDomain,chapterId:nextChapter,objectiveId:nextObjective,status:"all",unpublishedOnly:false});
    document.getElementById("editorial-questions")?.scrollIntoView({block:"start"});
  }

  const selectedCoverage=coverage.find(item=>item.track===track);
  const domainOptions=selectedCoverage?.domains??[];
  const chapterOptions=domainOptions.find(item=>item.id===domainId)?.chapters??[];
  const objectiveOptions=chapterOptions.find(item=>item.id===chapterId)?.objectives??[];
  const selectedIndex=questions.findIndex(question=>question.id===selectedId);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const payload = await readJson<{data:{roles:Role[];canRead:boolean}}>(await fetch("/api/admin/access",{cache:"no-store"}));
        if (!active) return;
        setRoles(payload.data.roles);
        if (!payload.data.canRead) setAccessError("Ce compte candidat n’a pas accès à l’espace éditorial.");
      } catch (caught) {
        if (active) setAccessError(caught instanceof Error ? caught.message : "Connexion requise.");
      } finally {
        if (active) setAccessLoaded(true);
      }
    })();
    return () => { active = false; };
  },[]);

  useEffect(() => {
    if (!canRead) return;
    void loadQueues();
    return ()=>{++queueRequest.current;};
  },[canRead,loadQueues]);

  const loadDetail = useCallback(async (id:string) => {
    const requestId=++detailRequest.current;
    setSelectedId(id);setDetail(null);setCorrectionReportId("");setComment("");setError("");setNotice("");setLoading(true);
    try {
      const payload = await readJson<{data:QuestionDetail}>(await fetch("/api/admin/questions/"+encodeURIComponent(id),{cache:"no-store"}));
      if(requestId===detailRequest.current)setDetail(payload.data);
    } catch (caught) {
      if(requestId===detailRequest.current)setError(caught instanceof Error ? caught.message : "Impossible de charger la question.");
    } finally { if(requestId===detailRequest.current)setLoading(false); }
  },[]);

  const currentVersion = useMemo(
    () => detail?.question.versions.find(version=>version.version===detail.question.currentVersion) ?? null,
    [detail]
  );
  const currentReviews = detail?.question.reviews ?? [];
  const reviewFor = (stage:string) => currentReviews.find(review=>review.stage===stage);

  async function submitReview(stage:"source"|"pedagogical"|"expert",decision:"approved"|"rejected") {
    if (!detail) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await readJson(await fetch("/api/admin/questions/"+encodeURIComponent(detail.question.id)+"/reviews",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({stage,decision,...(comment.trim()?{comment:comment.trim()}:{})})
      }));
      setComment("");
      await loadDetail(detail.question.id);
      await loadQueues();
      setNotice("La décision a été enregistrée dans l’historique de la version.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "La validation a échoué."); }
    finally { setBusy(false); }
  }

  async function publishQuestion() {
    if (!detail) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await readJson(await fetch("/api/admin/questions/"+encodeURIComponent(detail.question.id)+"/publish",{method:"POST"}));
      await loadDetail(detail.question.id);
      await loadQueues();
      setNotice("La question a été publiée.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "La publication a échoué."); }
    finally { setBusy(false); }
  }

  async function markReport(reportId:string) {
    setBusy(true); setError(""); setNotice("");
    try {
      await readJson(await fetch("/api/admin/question-reports/"+encodeURIComponent(reportId)+"/review",{method:"POST"}));
      setNotice("Le signalement est maintenant en cours d’examen.");
      await loadQueues();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Impossible de mettre le signalement en examen."); }
    finally { setBusy(false); }
  }

  async function prepareCorrection(report:Report) {
    ++detailRequest.current;setLoading(false);setComment("");
    setBusy(true); setError(""); setNotice("");
    try {
      const payload = await readJson<{data:QuestionDetail}>(await fetch("/api/admin/questions/"+encodeURIComponent(report.questionId),{cache:"no-store"}));
      const version = payload.data.question.versions.find(item=>item.version===payload.data.question.currentVersion);
      if (!version) throw new Error("La version courante est introuvable.");
      setSelectedId(report.questionId); setDetail(payload.data); setCorrectionReportId(report.id);
      setCorrectedPrompt(version.prompt); setCorrectedOptions(version.options.map(option=>option.text));
      setCorrectedAnswerId(version.correctOptionId); setCorrectedExplanation(version.explanation);
      setCorrectedDifficulty(String(version.difficulty)); setCorrectedSeconds(String(version.estimatedSeconds));
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Impossible de préparer la correction."); }
    finally { setBusy(false); }
  }

  async function resolveReport(reportId:string, correctedVersion?: unknown) {
    setBusy(true); setError(""); setNotice("");
    try {
      await readJson(await fetch("/api/admin/question-reports/"+encodeURIComponent(reportId)+"/resolve",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({decision:correctedVersion ? "corrected" : reportDecision,adminComment:reportComment.trim(),...(correctedVersion ? {correctedVersion} : {})})
      }));
      setReportComment("");
      setCorrectionReportId("");
      setNotice("Le signalement a été traité.");
      await loadQueues();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Impossible de traiter le signalement."); }
    finally { setBusy(false); }
  }

  if (!accessLoaded) return <main style={{maxWidth:1100,margin:"0 auto",padding:24}}>Chargement de l’espace éditorial…</main>;
  if (accessError) return <main style={{maxWidth:760,margin:"0 auto",padding:24}}>
    <Link href="/" style={{color:"#9e0b24",fontWeight:700}}>← Accueil</Link>
    <section style={{...panelStyle,marginTop:40}}>
      <p style={{color:"#9e0b24",fontWeight:800}}>ACCÈS REFUSÉ</p>
      <h1 style={{fontSize:32,margin:"8px 0"}}>Espace éditorial</h1>
      <p>{accessError}</p>
      <p><Link href="/admin/signalements-contenus" style={{color:"#9e0b24",fontWeight:700}}>Accéder au traitement sécurisé des signalements</Link></p>
      <p><Link href="/connexion" style={{color:"#9e0b24",fontWeight:700}}>Se connecter</Link> avec un compte éditeur, expert-validateur ou administrateur.</p>
    </section>
  </main>;

  return <main style={{maxWidth:1240,margin:"0 auto",padding:"24px 18px 60px",color:"#292a26"}}>
    <header style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,flexWrap:"wrap",marginBottom:30}}>
      <div><Link href="/" style={{fontWeight:900,letterSpacing:".08em",color:"#292a26",textDecoration:"none"}}>CAPORAL<span style={{color:"#f04b21"}}>SPP</span></Link>
        <p style={{fontSize:11,color:"#77766d",margin:"8px 0 0"}}>ESPACE ÉDITORIAL · DONNÉES CONNECTÉES</p></div>
      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
        {roles.filter(role=>role!=="candidate").map(role=><span key={role} style={{padding:"6px 9px",borderRadius:99,background:"#f5f0e5",fontSize:10,fontWeight:800}}>{role==="expert_validator"?"EXPERT-VALIDATEUR":role.toUpperCase()}</span>)}
        <Link href="/admin/signalements-contenus" style={{fontSize:12,color:"#9e0b24",fontWeight:800}}>Tous les signalements (traitement sécurisé)</Link>
        <Link href="/admin/fiches" style={{fontSize:12,color:"#9e0b24",fontWeight:800}}>Fiches de cours</Link>
        <Link href="/admin/sujets-blancs" style={{fontSize:12,color:"#9e0b24",fontWeight:800}}>Sujets blancs à relire</Link>
        <Link href="/demo/admin" style={{fontSize:11,color:"#9e0b24",fontWeight:700}}>Voir la démo</Link>
      </div>
    </header>
    <section style={{marginBottom:22}}>
      <p style={{color:"#f04b21",fontSize:10,fontWeight:900,letterSpacing:".15em"}}>PILOTAGE PÉDAGOGIQUE</p>
      <h1 style={{fontSize:"clamp(34px,6vw,58px)",letterSpacing:"-.06em",lineHeight:1,margin:"8px 0 12px"}}>Validation éditoriale</h1>
      <p style={{maxWidth:760,color:"#77766d",fontSize:13,lineHeight:1.6}}>Examine les questions, contrôle les sources et valide chaque version avant publication. Les permissions sont contrôlées côté serveur à chaque action.</p>
    </section>
    {(error||notice)&&<div role="status" style={{...panelStyle,marginBottom:16,borderColor:error?"#e6b5ad":"#d6e5cf",background:error?"#fff4f1":"#f2f7ef",color:error?"#8e3028":"#3f6236"}}>{error||notice}</div>}
    {coverage.length > 0 && <section style={{...panelStyle,marginBottom:18}}>
      <h2 style={{fontSize:19,margin:"0 0 6px"}}>Couverture pédagogique</h2>
      <p style={{fontSize:12,color:"#77766d"}}>Un objectif compte une seule fois. Seuls les objectifs avec une question publiée alimentent le diagnostic ; un brouillon n'est pas une validation. Les chiffres couvrent toute la voie, indépendamment des filtres de contenu, de statut et de la pagination.</p>
      {coverage.map(item=><div key={item.track} style={{marginTop:16}}>
        <h3 style={{fontSize:15}}>{trackLabels[item.track]} · {item.published}/{item.total} objectifs publiés</h3>
        <progress value={item.published} max={item.total} aria-label={"Objectifs publiés : "+trackLabels[item.track]} style={{width:"100%",accentColor:"#426b39"}} />
        <p style={{fontSize:12}}>{item.pendingOnly} à valider · {item.missing} sans question active</p>
        {item.domains.map(domain=><details key={domain.id} style={{borderTop:"1px solid #eee9df",padding:"9px 0"}}>
          <summary style={{cursor:"pointer",fontSize:12,fontWeight:700}}>{domain.title} · {domain.published}/{domain.total} publiés · {domain.pendingOnly} à valider · {domain.missing} manquants</summary>
          <button type="button" disabled={busy} style={{...buttonStyle,marginTop:8}} onClick={()=>browseCoverage(item.track,domain.id)}>Examiner ce domaine</button>
          {domain.chapters.map(chapter=><div key={chapter.id} style={{margin:"12px 0 4px 12px"}}>
            <button type="button" disabled={busy} style={{...buttonStyle,textAlign:"left"}} onClick={()=>browseCoverage(item.track,domain.id,chapter.id)}>{chapter.title}</button>
            <ul style={{fontSize:11,lineHeight:1.55,paddingLeft:20,margin:"5px 0"}}>{chapter.objectives.map(objective=><li key={objective.id}><button type="button" disabled={busy} style={{border:0,background:"none",textDecoration:"underline",color:"#75301b",cursor:"pointer",textAlign:"left",font:"inherit",padding:"4px 0"}} onClick={()=>browseCoverage(item.track,domain.id,chapter.id,objective.id)}>{objective.title}</button> : {objective.published>0?`${objective.published} publiée(s)`:objective.inReview>0?`${objective.inReview} à valider`:"à rédiger"}</li>)}</ul>
          </div>)}
        </details>)}
      </div>)}
    </section>}
    <section id="editorial-questions" style={{...panelStyle,marginBottom:18}} aria-busy={queueLoading}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
        <div><h2 style={{fontSize:19,margin:"0 0 5px"}}>Banque de questions</h2><p role="status" style={{fontSize:11,color:"#77766d",margin:0}}>{queueLoading?"Chargement…":questionTotal===0?"Aucune question":`Questions ${questionOffset+1} à ${questionOffset+questions.length} sur ${questionTotal}`}</p></div>
        <button type="button" disabled={busy||queueLoading} style={buttonStyle} onClick={()=>void loadQueues()}>Actualiser</button>
      </div>
      <fieldset disabled={busy} style={{border:0,padding:0,display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:10,margin:"14px 0"}}>
        <legend style={{fontSize:12,fontWeight:800}}>Filtrer les questions</legend>
        <label style={{fontSize:11,fontWeight:700}}>Parcours<select value={track} onChange={event=>changeFilters({track:event.target.value})} style={filterStyle}><option value="all">Tous</option><option value="external-classic">Classique</option><option value="external-spv">SPV</option></select></label>
        <label style={{fontSize:11,fontWeight:700}}>Domaine<select disabled={!selectedCoverage} value={domainId} onChange={event=>changeFilters({domainId:event.target.value})} style={filterStyle}><option value="">Tous les domaines</option>{domainOptions.map(domain=><option key={domain.id} value={domain.id}>{domain.title}</option>)}</select></label>
        <label style={{fontSize:11,fontWeight:700}}>Chapitre<select disabled={!domainId} value={chapterId} onChange={event=>changeFilters({chapterId:event.target.value})} style={filterStyle}><option value="">Tous les chapitres</option>{chapterOptions.map(chapter=><option key={chapter.id} value={chapter.id}>{chapter.title}</option>)}</select></label>
        <label style={{fontSize:11,fontWeight:700}}>Objectif<select disabled={!chapterId} value={objectiveId} onChange={event=>changeFilters({objectiveId:event.target.value})} style={filterStyle}><option value="">Tous les objectifs</option>{objectiveOptions.map(objective=><option key={objective.id} value={objective.id}>{objective.title}</option>)}</select></label>
        <label style={{fontSize:11,fontWeight:700}}>Statut<select value={status} onChange={event=>changeFilters({status:event.target.value})} style={filterStyle}><option value="all">Tous</option>{Object.entries(statusLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        <label style={{fontSize:11,fontWeight:700}}>Ordre<select value={order} onChange={event=>changeFilters({order:event.target.value})} style={filterStyle}><option value="coverage">Priorité aux objectifs non publiés</option><option value="recent">Plus récemment modifiées</option></select></label>
        <label style={{display:"flex",alignItems:"center",gap:7,fontSize:12,fontWeight:700}}><input type="checkbox" checked={unpublishedOnly} onChange={event=>changeFilters({unpublishedOnly:event.target.checked})}/> Objectifs sans question publiée uniquement</label>
      </fieldset>
      <p style={{fontSize:11,color:"#77766d"}}>Choisis une voie pour accéder aux domaines, puis aux chapitres et objectifs. Les questions prioritaires restent soumises aux mêmes validations.</p>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(240px,100%),1fr))",gap:9,marginTop:16}}>
        {questions.map(question=><button type="button" key={question.id} disabled={busy||queueLoading} aria-pressed={selectedId===question.id} onClick={()=>void loadDetail(question.id)} style={{...buttonStyle,textAlign:"left",borderColor:selectedId===question.id?"#f04b21":"#e6e1d6",background:selectedId===question.id?"#fff4ef":"#fffef8",borderRadius:12,padding:13}}>
          <strong style={{display:"block",fontSize:13,overflowWrap:"anywhere",lineHeight:1.45}}>{question.promptPreview}</strong>
          <span style={{display:"block",fontSize:10,color:"#77766d",marginTop:7}}>{trackLabels[question.track]??question.track} · {question.domainLabel}</span>
          <span style={{display:"block",fontSize:11,marginTop:5}}>{question.chapterLabel} · {question.objectiveLabel}</span>
          <span style={{display:"block",fontSize:11,marginTop:6}}>{statusLabels[question.status]??question.status} · V{question.currentVersion}</span>
          {question.objectiveUnpublished&&<span style={{display:"block",fontSize:10,color:"#8e3028",marginTop:5}}>Objectif sans question publiée</span>}
        </button>)}
        {!queueLoading&&questions.length===0&&<p style={{fontSize:12,color:"#77766d"}}>Aucune question ne correspond à ces filtres.</p>}
      </div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,marginTop:16,flexWrap:"wrap"}}>
        <span style={{fontSize:10,color:"#77766d"}}>Page {Math.floor(questionOffset/50)+1} / {Math.max(1,Math.ceil(questionTotal/50))}</span>
        <div style={{display:"flex",gap:8}}>
          <button type="button" disabled={busy||queueLoading||questionOffset===0} style={buttonStyle} onClick={()=>{clearSelection();setQuestionOffset(value=>Math.max(0,value-50));}}>Précédent</button>
          <button type="button" disabled={busy||queueLoading||questionOffset+50>=questionTotal} style={buttonStyle} onClick={()=>{clearSelection();setQuestionOffset(value=>value+50);}}>Suivant</button>
        </div>
      </div>
    </section>
    {loading&&<p>Chargement de la question…</p>}
    {detail&&currentVersion&&<section style={{...panelStyle,marginBottom:18}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
        <div><p style={{fontSize:10,color:"#f04b21",fontWeight:900,letterSpacing:".12em",margin:0}}>QUESTION · VERSION {currentVersion.version}</p>
          <h2 style={{fontSize:20,margin:"8px 0"}}>{detail.domainLabel} · {detail.chapterLabel}</h2>
          <p style={{fontSize:11,color:"#77766d",margin:0}}>{trackLabels[detail.question.track]} · {statusLabels[detail.question.status]}</p></div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <button type="button" disabled={busy||queueLoading||selectedIndex<=0} style={buttonStyle} onClick={()=>void loadDetail(questions[selectedIndex-1].id)}>Question précédente</button>
          <button type="button" disabled={busy||queueLoading||selectedIndex<0||selectedIndex>=questions.length-1} style={buttonStyle} onClick={()=>void loadDetail(questions[selectedIndex+1].id)}>Question suivante</button>
          <button type="button" disabled={busy} style={buttonStyle} onClick={()=>void loadDetail(detail.question.id)}>Actualiser la fiche</button>
        </div>
      </div>
      <p style={{fontSize:11,color:"#77766d"}}>{selectedIndex>=0?`Question ${questionOffset+selectedIndex+1} sur ${questionTotal} dans la file actuelle. La navigation n'enregistre aucune décision.`:"Cette question n’est plus dans la file filtrée ; la fiche reste ouverte pour terminer la relecture. Retourne à la liste pour sélectionner la suivante."}</p>
      <h3 style={{fontSize:18,lineHeight:1.5,margin:"24px 0 14px"}}>{currentVersion.prompt}</h3>
      <ol style={{paddingLeft:22,display:"grid",gap:8,fontSize:13}}>{currentVersion.options.map(option=><li key={option.id} style={{fontWeight:option.id===currentVersion.correctOptionId?800:400}}>{option.text}{option.id===currentVersion.correctOptionId?" · Réponse attendue":""}</li>)}</ol>
      <div style={{background:"#f6f2e8",borderRadius:12,padding:14,marginTop:18}}><strong style={{fontSize:12}}>Explication pédagogique</strong><p style={{fontSize:12,lineHeight:1.6,marginBottom:0}}>{currentVersion.explanation}</p></div>
      <div style={{marginTop:20}}>
        <h3 style={{fontSize:14}}>Sources de la version</h3>
        {currentVersion.sources.map(source=><article key={source.id} style={{borderTop:"1px solid #eee9df",padding:"12px 0",fontSize:11}}>
          <strong>{source.title}</strong><p style={{margin:"4px 0",color:"#77766d"}}>{source.issuer} · {source.reference} · Vérifiée le {source.verifiedAt}</p>
          {source.url&&<a href={source.url} target="_blank" rel="noreferrer" style={{color:"#9e0b24",fontWeight:700}}>Consulter la source ↗</a>}
          {source.licenseNote&&<p style={{margin:"5px 0"}}>Licence : {source.licenseNote}</p>}
        </article>)}
      </div>
      <div style={{marginTop:20}}>
        <h3 style={{fontSize:14}}>Historique des validations · version {currentVersion.version}</h3>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:8}}>
          {(["source","pedagogical","expert"] as const).map(stage=>{const review=reviewFor(stage);return <div key={stage} style={{padding:12,borderRadius:10,background:"#f7f4ed"}}>
            <strong style={{fontSize:11}}>{stageLabels[stage]}</strong><p style={{fontSize:11,margin:"6px 0 0",color:review?.decision==="approved"?"#426b39":review?.decision==="rejected"?"#9a3832":"#77766d"}}>{review?review.decision==="approved"?"Validée":"Refusée":"En attente"}</p>
            {review&&<small style={{fontSize:9,color:"#77766d"}}>{review.reviewedAt}{review.comment?" · "+review.comment:""}</small>}
          </div>;})}
        </div>
      </div>
      <div style={{marginTop:20}}>
        <label style={{display:"grid",gap:6,fontSize:11,fontWeight:800}}>Commentaire de validation (facultatif)<textarea value={comment} onChange={event=>setComment(event.target.value)} maxLength={2000} rows={3} style={{width:"100%",padding:11,border:"1px solid #ded9cc",borderRadius:10,font:"inherit",resize:"vertical"}} /></label>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:12}}>
          {canEdit&&!reviewFor("source")&&["draft","source-check"].includes(detail.question.status)&&<><button disabled={busy} style={buttonStyle} onClick={()=>submitReview("source","approved")}>Valider les sources</button><button disabled={busy} style={{...buttonStyle,color:"#9a3832"}} onClick={()=>submitReview("source","rejected")}>Refuser les sources</button></>}
          {canEdit&&!reviewFor("pedagogical")&&reviewFor("source")?.decision==="approved"&&<><button disabled={busy} style={buttonStyle} onClick={()=>submitReview("pedagogical","approved")}>Valider la pédagogie</button><button disabled={busy} style={{...buttonStyle,color:"#9a3832"}} onClick={()=>submitReview("pedagogical","rejected")}>Refuser la pédagogie</button></>}
          {canExpert&&detail.requiresExpertValidation&&!reviewFor("expert")&&reviewFor("source")?.decision==="approved"&&reviewFor("pedagogical")?.decision==="approved"&&<><button disabled={busy} style={buttonStyle} onClick={()=>submitReview("expert","approved")}>Valider l’expertise</button><button disabled={busy} style={{...buttonStyle,color:"#9a3832"}} onClick={()=>submitReview("expert","rejected")}>Refuser l’expertise</button></>}
          {isAdmin&&detail.question.status!=="published"&&<button disabled={busy||reviewFor("source")?.decision!=="approved"||reviewFor("pedagogical")?.decision!=="approved"||(detail.requiresExpertValidation&&reviewFor("expert")?.decision!=="approved")} style={{...buttonStyle,background:"#f04b21",color:"#fff",borderColor:"#f04b21"}} onClick={publishQuestion}>Publier cette version</button>}
        </div>
        <p style={{fontSize:10,color:"#77766d",lineHeight:1.5,marginTop:10}}>Les boutons reflètent les rôles connus de la session. Le serveur vérifie à nouveau les droits, l’ordre des validations et les prérequis avant toute écriture.</p>
      </div>
    </section>}
    <section style={panelStyle}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
        <div><h2 style={{fontSize:19,margin:"0 0 6px"}}>Signalements des candidats</h2>
          <p style={{fontSize:11,color:"#77766d",margin:"0 0 14px"}}>{reportTotal===0?"Aucun signalement":`Signalements ${reportOffset+1} à ${reportOffset+reports.length} sur ${reportTotal}`} · les propositions des candidats ne modifient jamais directement les corrigés.</p></div>
        <label style={{fontSize:11,fontWeight:700}}>État <select disabled={busy||queueLoading} value={reportStatus} onChange={event=>{setReportStatus(event.target.value);setReportOffset(0);}} style={{marginLeft:5,padding:8,borderRadius:8,border:"1px solid #ded9cc"}}>
          <option value="all">Tous</option><option value="open">À examiner</option><option value="in-review">En cours d’examen</option><option value="resolved">Traités</option>
        </select></label>
      </div>
      {reports.map(report=><article key={report.id} style={{borderTop:"1px solid #eee9df",padding:"14px 0"}}>
        <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
          <strong style={{fontSize:12}}>Question {report.questionId.slice(0,8).toUpperCase()} · version {report.questionVersion}</strong>
          <span style={{fontSize:10,fontWeight:800,color:report.status==="resolved"?"#426b39":report.status==="in-review"?"#354f91":"#8a4b13"}}>{report.status==="in-review"?"En cours d’examen":report.status==="resolved"?"Traité":"À examiner"}</span>
        </div>
        <p style={{fontSize:11,color:"#77766d",margin:"7px 0 3px"}}>Énoncé signalé : {report.questionPromptSnapshot}</p>
        <p style={{fontSize:12,lineHeight:1.5,margin:"7px 0"}}>{report.description}</p>
        <p style={{fontSize:10,color:"#77766d",margin:"4px 0"}}>{report.category} · {report.submittedAt}{report.suggestedAnswer?" · Proposition : "+report.suggestedAnswer:""}</p>
        {report.status==="resolved"&&<p style={{fontSize:10,color:"#77766d",margin:"6px 0"}}>Décision : {report.decision??"—"}{report.adminComment?" · Commentaire éditorial : "+report.adminComment:""}</p>}
        {report.status!=="resolved"&&<div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center",marginTop:9}}>
          {(canEdit||isAdmin)&&report.status==="open"&&<button disabled={busy} style={buttonStyle} onClick={()=>markReport(report.id)}>Prendre en charge</button>}
          {isAdmin&&report.status==="in-review"&&<><select value={reportDecision} onChange={event=>setReportDecision(event.target.value)} style={{padding:8,borderRadius:8,border:"1px solid #ded9cc",fontSize:11}}><option value="confirmed-no-change">Aucune correction nécessaire</option><option value="suspended">Suspendre la question</option><option value="rejected">Signalement rejeté</option><option value="duplicate">Doublon</option></select><input aria-label="Commentaire administrateur" value={reportComment} onChange={event=>setReportComment(event.target.value)} placeholder="Commentaire obligatoire" style={{minWidth:180,padding:8,borderRadius:8,border:"1px solid #ded9cc",fontSize:11}}/><button disabled={busy||!reportComment.trim()} style={buttonStyle} onClick={()=>resolveReport(report.id)}>Traiter</button><button disabled={busy} style={buttonStyle} onClick={()=>prepareCorrection(report)}>Préparer une correction</button></>}
        </div>}
        {correctionReportId===report.id&&detail&&<div style={{marginTop:14,padding:14,borderRadius:12,background:"#fff8ef",border:"1px solid #f0d7b8"}}>
          <strong style={{fontSize:12}}>Nouvelle version · V{detail.question.currentVersion+1}</strong>
          <p style={{fontSize:10,color:"#77766d"}}>La version actuelle est préremplie. Les sources existantes seront conservées ; elles devront être revérifiées dans le nouveau cycle éditorial.</p>
          <label style={{display:"grid",gap:5,fontSize:11,fontWeight:800}}>Énoncé<textarea rows={3} value={correctedPrompt} onChange={event=>setCorrectedPrompt(event.target.value)} style={{width:"100%",padding:9,border:"1px solid #ded9cc",borderRadius:8,font:"inherit"}} /></label>
          <div style={{display:"grid",gap:8,marginTop:10}}>{correctedOptions.map((option,index)=><label key={index} style={{display:"grid",gridTemplateColumns:"22px 1fr",gap:8,alignItems:"center",fontSize:11}}><input type="radio" name={"correct-"+report.id} checked={detail.question.versions.find(version=>version.version===detail.question.currentVersion)?.options[index]?.id===correctedAnswerId} onChange={()=>{const current=detail.question.versions.find(version=>version.version===detail.question.currentVersion);if(current)setCorrectedAnswerId(current.options[index].id);}}/><input aria-label={"Proposition "+(index+1)} value={option} onChange={event=>setCorrectedOptions(current=>current.map((item,i)=>i===index?event.target.value:item))} style={{padding:9,border:"1px solid #ded9cc",borderRadius:8}} /></label>)}</div>
          <label style={{display:"grid",gap:5,fontSize:11,fontWeight:800,marginTop:10}}>Explication<textarea rows={3} value={correctedExplanation} onChange={event=>setCorrectedExplanation(event.target.value)} style={{width:"100%",padding:9,border:"1px solid #ded9cc",borderRadius:8,font:"inherit"}} /></label>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:10}}><label style={{fontSize:11}}>Difficulté <select value={correctedDifficulty} onChange={event=>setCorrectedDifficulty(event.target.value)} style={{padding:8,borderRadius:8}}>{[1,2,3,4].map(value=><option key={value} value={value}>{value}/4</option>)}</select></label><label style={{fontSize:11}}>Temps estimé (s) <input type="number" min="10" max="3600" value={correctedSeconds} onChange={event=>setCorrectedSeconds(event.target.value)} style={{width:90,padding:8,borderRadius:8,border:"1px solid #ded9cc"}}/></label></div>
          <p style={{fontSize:10,color:"#77766d"}}>{detail.question.versions.find(version=>version.version===detail.question.currentVersion)?.sources.length??0} source(s) reprises de la version précédente.</p>
          <div style={{display:"flex",gap:8,marginTop:10,flexWrap:"wrap"}}><button disabled={busy||!reportComment.trim()||!correctedPrompt.trim()||correctedOptions.some(value=>!value.trim())||!correctedExplanation.trim()||!correctedAnswerId||!Number.isInteger(Number(correctedSeconds))||Number(correctedSeconds)<10||Number(correctedSeconds)>3600} style={{...buttonStyle,background:"#f04b21",color:"#fff",borderColor:"#f04b21"}} onClick={()=>{const current=detail.question.versions.find(version=>version.version===detail.question.currentVersion);if(!current)return;const correctedVersion={version:detail.question.currentVersion+1,prompt:correctedPrompt.trim(),options:current.options.map((option,index)=>({id:option.id,text:correctedOptions[index].trim()})),correctOptionId:correctedAnswerId,explanation:correctedExplanation.trim(),difficulty:Number(correctedDifficulty),estimatedSeconds:Number(correctedSeconds),sources:current.sources};void resolveReport(report.id,correctedVersion);}}>Enregistrer la nouvelle version</button><button style={buttonStyle} onClick={()=>setCorrectionReportId("")}>Annuler</button></div>
        </div>}
      </article>)}
      {reports.length===0&&<p style={{fontSize:12,color:"#77766d"}}>Aucun signalement enregistré sur cette page.</p>}
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,marginTop:12,flexWrap:"wrap"}}>
        <span style={{fontSize:10,color:"#77766d"}}>Page {Math.floor(reportOffset/50)+1} / {Math.max(1,Math.ceil(reportTotal/50))}</span>
        <div style={{display:"flex",gap:8}}>
          <button type="button" disabled={busy||queueLoading||reportOffset===0} style={{...buttonStyle,opacity:reportOffset===0?0.45:1,cursor:reportOffset===0?"not-allowed":"pointer"}} onClick={()=>setReportOffset(value=>Math.max(0,value-50))}>Précédent</button>
          <button type="button" disabled={busy||queueLoading||reportOffset+50>=reportTotal} style={{...buttonStyle,opacity:reportOffset+50>=reportTotal?0.45:1,cursor:reportOffset+50>=reportTotal?"not-allowed":"pointer"}} onClick={()=>setReportOffset(value=>value+50)}>Suivant</button>
        </div>
      </div>
    </section>
    <footer style={{marginTop:24,fontSize:10,color:"#77766d",lineHeight:1.6}}>Espace réservé aux rôles éditoriaux. La démonstration publique reste séparée et ne donne aucun droit réel. Les migrations Neon ne sont pas exécutées automatiquement.</footer>
  </main>;
}
