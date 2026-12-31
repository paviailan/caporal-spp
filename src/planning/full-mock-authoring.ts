import {getTrackPedagogicalCatalog} from "./catalog";
import {getOfficialMockExamPolicyRecord} from "./official-exam-policy";
import {MOCK_OPTION_IDS,validateFullMockDraft,type FullMockDraft,type MockPartDraft,type MockQuestion,type MockOptionId,type MockDocumentSection} from "./full-mock-subject";
import {MockReviewError,requiredMockReviews} from "./full-mock-review";
import {isFullMockPartId,fullMockQuestionPrefix,fullMockQuestionRange,type FullMockPartId} from "./full-mock-format";

export type MockEditableContent=Pick<FullMockDraft,"title"|"sources"|"parts">;
export interface MockRevisionAction{action:"create-version";subjectId:string;baseVersion:number;content:MockEditableContent;confirmed:true}
const fail=(label:string):never=>{throw new MockReviewError(400,"Vérifie "+label+".")};
function record(raw:unknown,keys:readonly string[],label:string):Record<string,unknown>{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return fail(label);
 const value=raw as Record<string,unknown>;
 if(Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)))return fail(label);
 return value;
}
function str(raw:unknown,max:number,label:string):string{
 if(typeof raw!=="string"||!raw.trim()||raw.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(raw))return fail(label);
 return raw.trim();
}
function array(raw:unknown,min:number,max:number,label:string):unknown[]{
 if(!Array.isArray(raw)||raw.length<min||raw.length>max)return fail(label);
 return raw;
}
function id(raw:unknown,pattern:RegExp,label:string):string{
 const value=str(raw,100,label);if(!pattern.test(value))return fail(label);return value;
}
function idSet(raw:unknown,min:number,max:number,pattern:RegExp,label:string):string[]{
 const ids=array(raw,min,max,label).map(v=>id(v,pattern,label));
 if(new Set(ids).size!==ids.length)return fail(label);
 return ids.sort();
}
function doc(raw:unknown):MockDocumentSection{
 const d=record(raw,["id","title","text"],"les passages du dossier");
 return {id:id(d.id,/^[A-Za-z0-9-]{1,32}$/,"l’identifiant du passage"),title:str(d.title,160,"le titre du passage"),text:str(d.text,14000,"le passage")};
}
function question(raw:unknown,partId:FullMockPartId):MockQuestion{
 const reading=partId==="text-document-qcm";
 const q=record(raw,["id","objectiveIds","prompt","options","correctOptionIds","explanation","evidenceSectionIds"],"les champs de la question");
 const qid=id(q.id,new RegExp('^'+fullMockQuestionPrefix(partId)+'[0-9]{2}$'),"l’identifiant de question");
 const options=array(q.options,4,4,"les quatre options").map((o,i)=>{
  const v=record(o,["id","text"],"les options");
  if(v.id!==MOCK_OPTION_IDS[i])return fail("l’ordre des options A à D");
  return {id:MOCK_OPTION_IDS[i],text:str(v.text,1000,"le texte de l’option")};
 });
 return {id:qid,objectiveIds:idSet(q.objectiveIds,1,12,/^[A-Z0-9-]{1,80}$/,"les objectifs"),
  prompt:str(q.prompt,3000,"l’énoncé"),options,
  correctOptionIds:idSet(q.correctOptionIds,1,3,/^[A-D]$/,"la clé de correction") as MockOptionId[],
  explanation:str(q.explanation,4000,"l’explication"),
  evidenceSectionIds:idSet(q.evidenceSectionIds,reading?1:0,reading?12:0,/^[A-Za-z0-9-]{1,32}$/,"les références de passages")};
}
export function parseMockEditableContent(raw:unknown):MockEditableContent{
 const b=record(raw,["title","sources","parts"],"les champs éditables du sujet");
 const sources=array(b.sources,4,12,"les références").map(s=>{
  const v=record(s,["title","url","reference"],"les champs de référence");
  const url=str(v.url,2048,"le lien de référence");
  let link:URL;try{link=new URL(url)}catch{return fail("le lien de référence")}
  if(link.protocol!=="https:"||!link.hostname||link.username||link.password||!url.startsWith("https://")||/\s/.test(url))return fail("le lien HTTPS sans identifiants");
  return {title:str(v.title,180,"le titre de référence"),url,reference:str(v.reference,1000,"la référence précise")};
 });
 if(new Set(sources.map(s=>s.url+"\u0000"+s.reference)).size!==sources.length)return fail("les références distinctes");
 const parts:MockPartDraft[]=array(b.parts,2,2,"les deux épreuves").map((p,i)=>{
  const v=record(p,["id","durationMinutes","title","instructions","documents","questions"],"les champs de l’épreuve");
  const reading=i===0,partId=v.id;
  if(!isFullMockPartId(partId)||(reading?partId!=="text-document-qcm":partId==="text-document-qcm")||v.durationMinutes!==60)return fail("les deux épreuves de 60 minutes");
  const [min,max]=fullMockQuestionRange(partId);
  return {id:partId,durationMinutes:60,title:str(v.title,180,"le titre de l’épreuve"),instructions:str(v.instructions,3000,"les consignes"),
   documents:array(v.documents,reading?1:0,reading?12:0,"le dossier documentaire").map(doc),
   questions:array(v.questions,min,max,"le nombre de questions").map(q=>question(q,partId))};
 });
 return {title:str(b.title,180,"le titre du sujet"),sources,parts};
}
export function editableMockContent(draft:FullMockDraft):MockEditableContent{
 return {title:draft.title,sources:draft.sources,parts:draft.parts};
}
export function parseMockRevisionAction(raw:unknown):MockRevisionAction{
 const b=record(raw,["action","subjectId","baseVersion","content","confirmed"],"la demande de nouvelle version");
 if(b.action!=="create-version"||b.confirmed!==true||typeof b.subjectId!=="string"||!/^[a-z0-9-]{1,100}$/.test(b.subjectId)||
  typeof b.baseVersion!=="number"||!Number.isInteger(b.baseVersion)||b.baseVersion<1||b.baseVersion>=2147483647)return fail("la base et la confirmation de la version");
 return {action:"create-version",subjectId:b.subjectId,baseVersion:b.baseVersion,content:parseMockEditableContent(b.content),confirmed:true};
}
export function createMockRevisedDraft(base:FullMockDraft,content:unknown,authoredAt:string):FullMockDraft{
 const next=parseMockEditableContent(content),previous=parseMockEditableContent(editableMockContent(base));
 if(JSON.stringify(previous)===JSON.stringify(next))throw new MockReviewError(409,"Aucune modification de contenu. Corrige le sujet avant de créer une version.");
 if(!/^\d{4}-\d{2}-\d{2}$/.test(authoredAt)||!Number.isFinite(Date.parse(authoredAt))||new Date(authoredAt).toISOString().slice(0,10)!==authoredAt)throw new MockReviewError(400,"Date de rédaction invalide.");
 const catalog=getTrackPedagogicalCatalog(base.track),policy=getOfficialMockExamPolicyRecord(base.track);
 const d:FullMockDraft={id:base.id,version:base.version+1,track:base.track,status:"draft",authoredAt,catalogueVersion:catalog.version,policyVersion:policy.version,scoring:base.scoring,requiredReviews:requiredMockReviews(base.track),...next};
 try{return validateFullMockDraft(d)}catch{throw new MockReviewError(400,"Vérifie la structure, les objectifs, les passages, les options et les clés de correction.")}
}
