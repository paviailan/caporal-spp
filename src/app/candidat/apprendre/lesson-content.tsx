import {safeSourceUrl} from "@/planning/content-source";
import type {LessonContent} from "@/planning/lessons";
export function LessonContentView({content}:{content:LessonContent}){
 return <>
  <p className="eyebrow">{content.level==="foundation"?"FONDAMENTAUX":"INTERMÉDIAIRE"} · SUPPORT PÉDAGOGIQUE</p>
  <h2>{content.title}</h2><p>{content.summary}</p>
  <h3>Méthode</h3><ol className="weeklySuggestions">{content.methods.map((m,i)=><li key={i}>{m}</li>)}</ol>
  <h3>Exemple raisonné</h3><div className="qcmCard"><p>{content.example.text}</p><p><strong>{content.example.question}</strong></p><p>{content.example.answer}</p><p>{content.example.reasoning}</p></div>
  <h3>À toi de jouer</h3><div className="qcmCard"><p>{content.exercise.text}</p><p><strong>{content.exercise.question}</strong></p>
  <details><summary>Voir la correction</summary><p>{content.exercise.answer}</p><p>{content.exercise.reasoning}</p></details></div>
  <h3>Sources et vérification</h3><p>Support original, distinct d'un sujet officiel. Références vérifiées le {content.verifiedAt.split("-").reverse().join("/")}.</p>
  <ul className="weeklySuggestions">{content.sources.map((s,i)=>{const url=safeSourceUrl(s.url);return <li key={i}>{url?<a href={url} target="_blank" rel="noreferrer">{s.title}</a>:<><strong>{s.title}</strong><small> · Lien à vérifier auprès de l’organisme.</small></>}<p>{s.reference}</p></li>})}</ul>
 </>;
}
