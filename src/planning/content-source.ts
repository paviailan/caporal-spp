/** Candidate-visible attribution, never a private answer key or editorial record. */
export interface ContentSource {
 title:string;reference:string;url?:string;issuer?:string;verifiedAt?:string;type?:string;
}
export function safeSourceUrl(raw:unknown):string|undefined{
 if(typeof raw!=="string"||raw.length>2048||!/^(https:\/\/)/.test(raw)||/\s/.test(raw))return undefined;
 try{const u=new URL(raw);
  // Preserve the bibliographic citation but do not expose links requesting
  // copyright/watermark bypass. A verified ordinary catalogue URL may replace
  // the source in a future editorial version; never guess one.
  if([...u.searchParams.keys()].some(k=>/^(skipCopyright|skipWatermark)$/i.test(k)))return undefined;
  return u.protocol==="https:"&&u.hostname&&!u.username&&!u.password?u.href:undefined;}catch{return undefined;}
}
export function candidateSources(raw:unknown):ContentSource[]{
 if(typeof raw==="string"){try{raw=JSON.parse(raw)}catch{return []}}
 if(!Array.isArray(raw))return [];
 const result:ContentSource[]=[];
 for(const source of raw.slice(0,20)){
  if(!source||typeof source!=="object"||typeof source.title!=="string"||!source.title.trim()||typeof source.reference!=="string"||!source.reference.trim())continue;
  const url=safeSourceUrl(source.url),issuer=typeof source.issuer==="string"&&source.issuer.trim()?source.issuer:undefined,verifiedAt=typeof source.verifiedAt==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(source.verifiedAt)?source.verifiedAt:undefined;
  const type=typeof source.type==="string"&&["official_regulatory","institutional","pedagogical","original_content","verified_complementary"].includes(source.type)?source.type:undefined;
  result.push({title:source.title,reference:source.reference,...(url?{url}:{}),...(issuer?{issuer}:{}),...(verifiedAt?{verifiedAt}:{}),...(type?{type}:{})});
 }
 return result;
}
