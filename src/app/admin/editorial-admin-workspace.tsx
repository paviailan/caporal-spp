"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type Role = "candidate" | "editor" | "expert_validator" | "admin";
type QuestionStatus = "draft" | "source-check" | "pedagogical-review" | "expert-validation" | "published" | "update-needed" | "suspended" | "archived";
type QuestionRow = {
  id: string; track: string; domainId: string; chapterId: string;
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
const panelStyle: React.CSSProperties = {
  border: "1px solid #e6e1d6", borderRadius: 16, background: "#fff", padding: 18
};

export function EditorialAdminWorkspace() {
  const [roles,setRoles] = useState<Role[]>([]);
  const [accessLoaded,setAccessLoaded] = useState(false);
  const [accessError,setAccessError] = useState("");
  const [questions,setQuestions] = useState<QuestionRow[]>([]);
  const [reports,setReports] = useState<Report[]>([]);
  const [status,setStatus] = useState("all");
  const [track,setTrack] = useState("all");
  const [selectedId,setSelectedId] = useState("");
  const [detail,setDetail] = useState<QuestionDetail|null>(null);
  const [loading,setLoading] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [comment,setComment] = useState("");
  const [reportDecision,setReportDecision] = useState("confirmed-no-change");
  const [reportComment,setReportComment] = useState("");

  const canRead = roles.some(role => role !== "candidate");
  const isAdmin = roles.includes("admin");
  const canEdit = roles.includes("editor") || isAdmin;
  const canExpert = roles.includes("expert_validator") || isAdmin;

  const loadQueues = useCallback(async () => {
    const params = new URLSearchParams();
    if (status !== "all") params.set("status",status);
    if (track !== "all") params.set("track",track);
    params.set("limit","50");
    const [questionPayload,reportPayload] = await Promise.all([
      readJson<{data:{items:QuestionRow[]}}>(await fetch("/api/admin/questions?"+params.toString(),{cache:"no-store"})),
      readJson<{data:{items:Report[]}}>(await fetch("/api/admin/question-reports?limit=50&offset=0",{cache:"no-store"}))
    ]);
    setQuestions(questionPayload.data.items);
    setReports(reportPayload.data.items);
    if (selectedId && !questionPayload.data.items.some(item=>item.id===selectedId)) setSelectedId("");
  },[status,track,selectedId]);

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
    let active = true;
    loadQueues().catch(caught => { if (active) setError(caught instanceof Error ? caught.message : "Impossible de charger les files."); });
    return () => { active = false; };
  },[canRead,loadQueues]);

  const loadDetail = useCallback(async (id:string) => {
    setSelectedId(id); setDetail(null); setError(""); setNotice(""); setLoading(true);
    try {
      const payload = await readJson<{data:QuestionDetail}>(await fetch("/api/admin/questions/"+encodeURIComponent(id),{cache:"no-store"}));
      setDetail(payload.data);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Impossible de charger la question.");
    } finally { setLoading(false); }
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
      setNotice("La décision a été enregistrée dans l’historique de la version.");
      await loadDetail(detail.question.id);
      await loadQueues();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "La validation a échoué."); }
    finally { setBusy(false); }
  }

  async function publishQuestion() {
    if (!detail) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await readJson(await fetch("/api/admin/questions/"+encodeURIComponent(detail.question.id)+"/publish",{method:"POST"}));
      setNotice("La question a été publiée.");
      await loadDetail(detail.question.id);
      await loadQueues();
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

  async function resolveReport(reportId:string) {
    setBusy(true); setError(""); setNotice("");
    try {
      await readJson(await fetch("/api/admin/question-reports/"+encodeURIComponent(reportId)+"/resolve",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({decision:reportDecision,adminComment:reportComment.trim()})
      }));
      setReportComment("");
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
      <p><Link href="/connexion" style={{color:"#9e0b24",fontWeight:700}}>Se connecter</Link> avec un compte éditeur, expert-validateur ou administrateur.</p>
    </section>
  </main>;

  return <main style={{maxWidth:1240,margin:"0 auto",padding:"24px 18px 60px",color:"#292a26"}}>
    <header style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,flexWrap:"wrap",marginBottom:30}}>
      <div><Link href="/" style={{fontWeight:900,letterSpacing:".08em",color:"#292a26",textDecoration:"none"}}>CAPORAL<span style={{color:"#f04b21"}}>SPP</span></Link>
        <p style={{fontSize:11,color:"#77766d",margin:"8px 0 0"}}>ESPACE ÉDITORIAL · DONNÉES CONNECTÉES</p></div>
      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
        {roles.filter(role=>role!=="candidate").map(role=><span key={role} style={{padding:"6px 9px",borderRadius:99,background:"#f5f0e5",fontSize:10,fontWeight:800}}>{role==="expert_validator"?"EXPERT-VALIDATEUR":role.toUpperCase()}</span>)}
        <Link href="/demo/admin" style={{fontSize:11,color:"#9e0b24",fontWeight:700}}>Voir la démo</Link>
      </div>
    </header>
    <section style={{marginBottom:22}}>
      <p style={{color:"#f04b21",fontSize:10,fontWeight:900,letterSpacing:".15em"}}>PILOTAGE PÉDAGOGIQUE</p>
      <h1 style={{fontSize:"clamp(34px,6vw,58px)",letterSpacing:"-.06em",lineHeight:1,margin:"8px 0 12px"}}>Validation éditoriale</h1>
      <p style={{maxWidth:760,color:"#77766d",fontSize:13,lineHeight:1.6}}>Examine les questions, contrôle les sources et valide chaque version avant publication. Les permissions sont contrôlées côté serveur à chaque action.</p>
    </section>
    {(error||notice)&&<div role="status" style={{...panelStyle,marginBottom:16,borderColor:error?"#e6b5ad":"#d6e5cf",background:error?"#fff4f1":"#f2f7ef",color:error?"#8e3028":"#3f6236"}}>{error||notice}</div>}
    <section style={{...panelStyle,marginBottom:18}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
        <div><h2 style={{fontSize:19,margin:"0 0 5px"}}>Banque de questions</h2><p style={{fontSize:11,color:"#77766d",margin:0}}>{questions.length} question(s) affichée(s)</p></div>
        <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
          <label style={{fontSize:11,fontWeight:700}}>Statut <select value={status} onChange={event=>setStatus(event.target.value)} style={{marginLeft:5,padding:8,borderRadius:8,border:"1px solid #ded9cc"}}><option value="all">Tous</option>{Object.entries(statusLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
          <label style={{fontSize:11,fontWeight:700}}>Parcours <select value={track} onChange={event=>setTrack(event.target.value)} style={{marginLeft:5,padding:8,borderRadius:8,border:"1px solid #ded9cc"}}><option value="all">Tous</option><option value="external-classic">Classique</option><option value="external-spv">SPV</option></select></label>
          <button style={buttonStyle} onClick={()=>loadQueues().catch(caught=>setError(String(caught)))}>Actualiser</button>
        </div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:9,marginTop:16}}>
        {questions.map(question=><button key={question.id} onClick={()=>loadDetail(question.id)} style={{...buttonStyle,textAlign:"left",borderColor:selectedId===question.id?"#f04b21":"#e6e1d6",background:selectedId===question.id?"#fff4ef":"#fffef8",borderRadius:12,padding:13}}>
          <strong style={{display:"block",fontSize:12,overflowWrap:"anywhere"}}>{question.id.slice(0,8).toUpperCase()} · V{question.currentVersion}</strong>
          <span style={{display:"block",fontSize:10,color:"#77766d",marginTop:7}}>{trackLabels[question.track]??question.track}</span>
          <span style={{display:"block",fontSize:11,marginTop:5}}>{statusLabels[question.status]??question.status}</span>
        </button>)}
        {questions.length===0&&<p style={{fontSize:12,color:"#77766d"}}>Aucune question ne correspond à ces filtres.</p>}
      </div>
    </section>
    {loading&&<p>Chargement de la question…</p>}
    {detail&&currentVersion&&<section style={{...panelStyle,marginBottom:18}}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
        <div><p style={{fontSize:10,color:"#f04b21",fontWeight:900,letterSpacing:".12em",margin:0}}>QUESTION · VERSION {currentVersion.version}</p>
          <h2 style={{fontSize:20,margin:"8px 0"}}>{detail.domainLabel} · {detail.chapterLabel}</h2>
          <p style={{fontSize:11,color:"#77766d",margin:0}}>{trackLabels[detail.question.track]} · {statusLabels[detail.question.status]}</p></div>
        <button style={buttonStyle} onClick={()=>loadDetail(detail.question.id)}>Actualiser la fiche</button>
      </div>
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
          {isAdmin&&detail.question.status!=="published"&&<button disabled={busy} style={{...buttonStyle,background:"#f04b21",color:"#fff",borderColor:"#f04b21"}} onClick={publishQuestion}>Publier cette version</button>}
        </div>
        <p style={{fontSize:10,color:"#77766d",lineHeight:1.5,marginTop:10}}>Les boutons reflètent les rôles connus de la session. Le serveur vérifie à nouveau les droits, l’ordre des validations et les prérequis avant toute écriture.</p>
      </div>
    </section>}
    <section style={panelStyle}>
      <h2 style={{fontSize:19,margin:"0 0 6px"}}>Signalements des candidats</h2>
      <p style={{fontSize:11,color:"#77766d",margin:"0 0 14px"}}>{reports.length} signalement(s) récents · les propositions des candidats ne modifient jamais directement les corrigés.</p>
      {reports.map(report=><article key={report.id} style={{borderTop:"1px solid #eee9df",padding:"14px 0"}}>
        <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
          <strong style={{fontSize:12}}>Question {report.questionId.slice(0,8).toUpperCase()} · version {report.questionVersion}</strong>
          <span style={{fontSize:10,fontWeight:800,color:report.status==="resolved"?"#426b39":report.status==="in-review"?"#354f91":"#8a4b13"}}>{report.status==="in-review"?"En cours d’examen":report.status==="resolved"?"Traité":"À examiner"}</span>
        </div>
        <p style={{fontSize:12,lineHeight:1.5,margin:"7px 0"}}>{report.description}</p>
        <p style={{fontSize:10,color:"#77766d",margin:"4px 0"}}>{report.category} · {report.submittedAt}{report.suggestedAnswer?" · Proposition : "+report.suggestedAnswer:""}</p>
        {report.status!=="resolved"&&<div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center",marginTop:9}}>
          {(canEdit||isAdmin)&&report.status==="open"&&<button disabled={busy} style={buttonStyle} onClick={()=>markReport(report.id)}>Prendre en charge</button>}
          {isAdmin&&<><select value={reportDecision} onChange={event=>setReportDecision(event.target.value)} style={{padding:8,borderRadius:8,border:"1px solid #ded9cc",fontSize:11}}><option value="confirmed-no-change">Aucune correction nécessaire</option><option value="corrected">Correction effectuée</option><option value="suspended">Suspendre la question</option><option value="rejected">Signalement rejeté</option><option value="duplicate">Doublon</option></select><input aria-label="Commentaire administrateur" value={reportComment} onChange={event=>setReportComment(event.target.value)} placeholder="Commentaire obligatoire" style={{minWidth:180,padding:8,borderRadius:8,border:"1px solid #ded9cc",fontSize:11}}/><button disabled={busy||!reportComment.trim()} style={buttonStyle} onClick={()=>resolveReport(report.id)}>Traiter</button></>}
        </div>}
      </article>)}
      {reports.length===0&&<p style={{fontSize:12,color:"#77766d"}}>Aucun signalement enregistré.</p>}
    </section>
    <footer style={{marginTop:24,fontSize:10,color:"#77766d",lineHeight:1.6}}>Espace réservé aux rôles éditoriaux. La démonstration publique reste séparée et ne donne aucun droit réel. Les migrations Neon ne sont pas exécutées automatiquement.</footer>
  </main>;
}
