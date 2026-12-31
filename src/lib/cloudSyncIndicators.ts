export type CloudIndicator = 'synced' | 'syncing' | 'pending' | 'paused' | 'error' | 'unverified';
export type CloudCollectionIndicators = Record<'feeds'|'saved'|'telegram'|'amazon'|'tags', CloudIndicator>;

/** A check requires a confirmed sync for this account and an exact current match. */
export function collectionIndicator(status:string, confirmed:boolean, matches:boolean, auto:boolean):CloudIndicator {
  if(status==='error')return 'error';
  if(status==='connecting'||status==='syncing')return 'syncing';
  if(!confirmed)return auto?'unverified':'paused';
  if(matches)return 'synced';
  return auto?'pending':'paused';
}
export function collectionMatches(current:ReadonlyMap<string,{sig:string}>, confirmed:ReadonlyMap<string,string>, count:number):boolean {
  return current.size===count && current.size===confirmed.size && [...current].every(([id,item])=>confirmed.get(id)===item.sig);
}
export function questIndicator(status:string):CloudIndicator {
  if(status==='Sincronizzato')return 'synced';
  if(status==='In corso…')return 'syncing';
  if(status==='Non disponibile')return 'error';
  return status==='Progressi locali'?'pending':'unverified';
}
