import {sanitizePersonalPalette,sanitizePaletteStore,type PersonalPaletteStore} from './customPalettes.ts';
import {sanitizeFeedView,type FeedViewPrefs} from './feedViewPrefs.ts';

// Keep comfortably below the Firestore document and field size limits, without
// capping the number of palettes stored locally.
export const MAX_CLOUD_PALETTE_JSON = 120000;
export interface CloudPreferenceExtras {
  personalPalettes?: PersonalPaletteStore;
  feedView?: FeedViewPrefs;
}
export function encodeCloudPalettes(value: PersonalPaletteStore): string | undefined {
  const json=JSON.stringify(sanitizePaletteStore(value));
  return new TextEncoder().encode(json).length<=MAX_CLOUD_PALETTE_JSON?json:undefined;
}
export function decodeCloudPalettes(value: unknown): PersonalPaletteStore | undefined {
  if(typeof value!=='string'||new TextEncoder().encode(value).length>MAX_CLOUD_PALETTE_JSON)return undefined;
  try {
    const raw=JSON.parse(value);
    if(!raw||!Array.isArray(raw.palettes)||!(raw.activeId===null||typeof raw.activeId==='string'))return undefined;
    if(raw.palettes.some((p:unknown)=>!sanitizePersonalPalette(p)))return undefined;
    const clean=sanitizePaletteStore(raw);
    if(clean.palettes.length!==raw.palettes.length||clean.activeId!==raw.activeId)return undefined;
    return clean;
  }catch{return undefined;}
}
export function decodeCloudFeedView(value:unknown): FeedViewPrefs | undefined {
  if(!value||typeof value!=='object')return undefined;
  const v=value as Record<string,unknown>;
  if(typeof v.platform!=='string'||!['all','rss','telegram','youtube'].includes(v.platform)||
    typeof v.category!=='string'||!v.category.trim()||v.category.length>100||
    typeof v.unreadOnly!=='boolean'||typeof v.order!=='string'||!['recent','unread','source'].includes(v.order))return undefined;
  return sanitizeFeedView(v);
}
export function withLegacyPreferenceFallback<T extends CloudPreferenceExtras>(remote:T,local:CloudPreferenceExtras):T {
  return {...remote,personalPalettes:remote.personalPalettes??local.personalPalettes,feedView:remote.feedView??local.feedView};
}

// On first migration only, preserve palettes created independently before cloud
// support existed. Remote wins the active selection and same-ID conflicts are
// retained under stable recovery IDs. Later syncs respect remote deletions.
export function mergeFirstCloudPalettes(remote:PersonalPaletteStore,local:PersonalPaletteStore):PersonalPaletteStore {
  const palettes=[...remote.palettes];
  for(const p of local.palettes){
    const same=palettes.find(q=>q.id===p.id);
    if(!same){palettes.push(p);continue;}
    if(JSON.stringify(same)===JSON.stringify(p))continue;
    let hash=2166136261;
    for(const c of JSON.stringify(p))hash=Math.imul(hash^c.charCodeAt(0),16777619);
    const prefix='p-recovered-'+(hash>>>0).toString(36);
    let id=prefix,i=0;
    while(palettes.some(q=>q.id===id&&!Object.keys(p).every(k=>k==='id'||JSON.stringify(q[k as keyof typeof q])===JSON.stringify(p[k as keyof typeof p]))))id=prefix+'-'+(++i);
    if(!palettes.some(q=>q.id===id))palettes.push({...p,id});
  }
  return sanitizePaletteStore({palettes,activeId:remote.activeId});
}
const migrationKey=(uid:string)=>'feedmiao_cloud_palette_migrated_v1_'+uid;
export function hasMigratedCloudPalettes(uid:string):boolean{
  try{return window.localStorage.getItem(migrationKey(uid))==='1';}catch{return false;}
}
export function markCloudPalettesMigrated(uid:string):void{
  try{window.localStorage.setItem(migrationKey(uid),'1');}catch{/* local storage unavailable */}
}
