/** Bound automatic metadata lookups to visible covers; manual taps are not throttled here.
 * Only origins and timestamps are retained for 60 seconds, never article URLs. */
export class CoverLookupBudget {
  private entries: {origin:string;at:number}[]=[];
  private readonly max:number;
  private readonly perOrigin:number;
  private readonly windowMs:number;
  private readonly now:()=>number;
  constructor(max=8,perOrigin=3,windowMs=60_000,now=Date.now){this.max=max;this.perOrigin=perOrigin;this.windowMs=windowMs;this.now=now;}
  reserve(url:string):boolean{
    let origin:string;
    try{const parsed=new URL(url);if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)return false;origin=parsed.origin;}catch{return false;}
    const now=this.now();
    this.entries=this.entries.filter(entry=>now-entry.at<this.windowMs);
    if(this.entries.length>=this.max||this.entries.filter(entry=>entry.origin===origin).length>=this.perOrigin)return false;
    this.entries.push({origin,at:now});return true;
  }
  clear(){this.entries=[];}
}
export const automaticCoverBudget=new CoverLookupBudget();
export const MAX_COVER_CANDIDATES=6;
export function selectAlternativeCover(candidates:readonly string[],excluded:readonly string[]=[]):string{
  return candidates.find(candidate=>candidate&&!excluded.includes(candidate))||'';
}
/** Only common image metadata values; explicit URL length and credential checks. */
export function normalizeCoverCandidate(raw:unknown,base:string):string{
  if(typeof raw!=='string'||!raw.trim()||raw.length>1800)return '';
  try{
    const url=new URL(raw.trim(),base);
    if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.href.length>1800)return '';
    const path=url.pathname.toLowerCase();
    if(/(?:pixel|tracker|spacer|1x1|blank\.gif|transparent\.png)/.test(path)||/\.(?:svg|mp3|mp4|m4a|webm|pdf)$/i.test(path)||url.hostname==='gravatar.com'&&path.startsWith('/avatar')||url.hostname==='feeds.feedburner.com'&&path.startsWith('/~r/'))return '';
    return url.href;
  }catch{return '';}
}
export function collectCoverCandidates(values:Iterable<unknown>,base:string):string[]{
  const urls=new Set<string>();
  for(const raw of values){
    const value=normalizeCoverCandidate(raw,base);
    if(value)urls.add(value);
    if(urls.size>=MAX_COVER_CANDIDATES)break;
  }
  return [...urls];
}
/** Extract bounded JSON-LD image values; no webpage execution and no recursive call stack. */
export function jsonLdCoverValues(raw:string):unknown[]{
  if(!raw||raw.length>140_000)return [];
  try{
    const stack:unknown[]=[JSON.parse(raw)],values:unknown[]=[];
    for(let i=0;stack.length&&i<300&&values.length<24;i++){
      const n=stack.pop();
      if(Array.isArray(n)){stack.push(...n.slice(0,40).reverse());continue;}
      if(!n||typeof n!=='object')continue;
      const rec=n as Record<string,unknown>;
      for(const img of (Array.isArray(rec.image)?rec.image.slice(0,6):[rec.image])){
        if(typeof img==='string')values.push(img);
        else if(img&&typeof img==='object'){const info=img as Record<string,unknown>;values.push(info.contentUrl,info.url);}
      }
      if(rec['@graph'])stack.push(rec['@graph']);
      if(rec.mainEntity)stack.push(rec.mainEntity);
    }
    return values;
  }catch{return [];}
}
