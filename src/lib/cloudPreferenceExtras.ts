import {normalizeSectionTags} from './notifications.ts';
import {mergeReadingSync,normalizeReadingSync,packReadingSync,unpackReadingSync,type ReadingSyncState} from './readingStatsSync.ts';
import {sanitizeDashboardPrefs,type DashboardPreferences} from './dashboardPrefs.ts';
import {decodeWeatherAccountPrefs,type WeatherAccountPrefs} from './miaoWeather.ts';
import {sanitizePersonalPalette,sanitizePaletteStore,type PersonalPaletteStore} from './customPalettes.ts';
import {sanitizeFeedView,type FeedViewPrefs} from './feedViewPrefs.ts';

// Keep comfortably below the Firestore document and field size limits, without
// capping the number of palettes stored locally.
export const MAX_CLOUD_PALETTE_JSON = 120000;
export interface CloudPreferenceExtras {
  personalPalettes?: PersonalPaletteStore;
  feedView?: FeedViewPrefs;
  dashboard?: DashboardPreferences;
  weather?: WeatherAccountPrefs;
  reading?:ReadingSyncState;
  feedTags?:string[];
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
  const dashboard=remote.dashboard??local.dashboard;
  const weather=remote.weather??local.weather;
  const reading=mergeReadingSync(local.reading,remote.reading);
  return {...remote,...(remote.feedTags!==undefined||local.feedTags!==undefined?{feedTags:remote.feedTags??local.feedTags}:{}),personalPalettes:remote.personalPalettes??local.personalPalettes,feedView:remote.feedView??local.feedView,...(dashboard?{dashboard}:{}),...(weather?{weather}:{}),...(reading?{reading}:{})};
}

/**
 * Extend the already deployed owner-only, size-bounded personalPalettesJson
 * preference envelope without changing the Firestore security rules. The
 * legacy palettes/activeId keys remain at the root for 2.9.4 clients. Old
 * snapshots lacking today never reset the local dashboard or weather choice.
 */
export function encodeCloudPreferenceEnvelope(value:CloudPreferenceExtras):string|undefined{
  if(!value.personalPalettes&&!value.dashboard&&!value.weather&&!value.reading&&value.feedTags===undefined)return undefined;
  const palettes=sanitizePaletteStore(value.personalPalettes??{palettes:[],activeId:null});
  const today={schema:1,...(value.dashboard?{dashboard:sanitizeDashboardPrefs(value.dashboard)}:{}),
    ...(value.weather?{weather:decodeWeatherAccountPrefs(value.weather)}:{})};
  const base={...palettes,...(value.dashboard||value.weather?{today}:{}),...(value.feedTags!==undefined?{feedTags:normalizeSectionTags(value.feedTags)}:{})};
  const reading=mergeReadingSync(undefined,normalizeReadingSync(value.reading));
  const encode=(count:number)=>JSON.stringify({...base,...(reading?{reading:packReadingSync({...reading,sessions:reading.sessions.slice(0,count)})}:{})});
  const fits=(json:string)=>new TextEncoder().encode(json).length<=MAX_CLOUD_PALETTE_JSON;
  const full=encode(reading?.sessions.length??0);
  if(fits(full))return full;
  // Preserve all palettes/layout and the clear marker. Keep as many recent
  // sessions as the deployed preference document permits; the device retains all 500.
  const empty=encode(0);if(!fits(empty))return undefined;
  let low=0,high=reading?.sessions.length??0;
  while(low<high){const mid=Math.ceil((low+high)/2);if(fits(encode(mid)))low=mid;else high=mid-1;}
  return encode(low);
}
export function decodeCloudReading(value:unknown):ReadingSyncState|undefined{
  if(typeof value!=='string'||new TextEncoder().encode(value).length>MAX_CLOUD_PALETTE_JSON)return undefined;
  try{return unpackReadingSync(JSON.parse(value)?.reading);}catch{return undefined;}
}
export function decodeCloudToday(value:unknown):Pick<CloudPreferenceExtras,'dashboard'|'weather'>{
  if(typeof value!=='string'||new TextEncoder().encode(value).length>MAX_CLOUD_PALETTE_JSON)return {};
  try{
    const today=JSON.parse(value)?.today;
    if(!today||today.schema!==1)return {};
    const d=today.dashboard;
    return {
      dashboard:d&&Array.isArray(d.sectionOrder)&&d.visibleSections&&typeof d.visibleSections==='object'?sanitizeDashboardPrefs(d):undefined,
      weather:decodeWeatherAccountPrefs(today.weather),
    };
  }catch{return {};}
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

export function decodeCloudFeedTags(value:unknown):string[]|undefined{
  if(typeof value!=='string'||new TextEncoder().encode(value).length>MAX_CLOUD_PALETTE_JSON)return undefined;
  try{const tags=JSON.parse(value)?.feedTags;return Array.isArray(tags)?normalizeSectionTags(tags):undefined;}catch{return undefined;}
}
