export type AdPlacement='today'|'quest'|'cards'|'statistics'|'feed'|'reader'|'telegram'|'youtube'|'weather';
export const ORIGINAL_AD_PLACEMENTS:readonly AdPlacement[]=['today','quest','cards','statistics'];
export function canShowBetaAd(placement:AdPlacement,supporter:boolean,hasOriginalContent:boolean){
 return !supporter&&hasOriginalContent&&ORIGINAL_AD_PLACEMENTS.includes(placement);
}
// No RSS placements until explicit editorial AND advertising clearance plus a separate value review.
export function readBetaSupporter():boolean{
 try{return JSON.parse(localStorage.getItem('feedmiao-beta-chest-v1')||'null')?.supporter===true;}
 catch{return true;}
}
