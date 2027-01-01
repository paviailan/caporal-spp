import {candidateSources,type ContentSource} from "@/planning/content-source";
export function ContentSources({sources,label="Sources de cette correction",empty="Aucune référence enregistrée pour cette version."}:{sources?:readonly ContentSource[];label?:string;empty?:string}){
 const items=candidateSources(sources);
 return <details className="contentSources"><summary>{label}{items.length?` (${items.length})`:""}</summary>
  {!items.length?<p>{empty}</p>:<ul className="weeklySuggestions">{items.map((s,i)=><li key={i} style={{overflowWrap:"anywhere"}}>
   <strong>{s.url?<a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>:s.title}</strong>{s.issuer&&<small> · {s.issuer}</small>}{!s.url&&s.type!=="original_content"&&<small> · Référence à retrouver auprès de l’organisme.</small>}
   <p>{s.reference}</p>{s.type==="original_content"&&<small>Contenu pédagogique original, pas une question officielle.</small>}{s.verifiedAt&&<small> Vérifié le {s.verifiedAt.split("-").reverse().join("/")}.</small>}
  </li>)}</ul>}
 </details>;
}
