import {canFetchEditorialFeed} from './editorialRegistry.ts';
import {SUGGESTED_FEEDS,type FeedSource,type FeedFetchStatus} from '../types/feed.ts';
export type StarterFeedInput=Omit<FeedSource,'id'|'enabled'>&{id?:string};

export const STARTER_GROUPS=[
  {id:'news',label:'Notizie',ids:['feed_ansa','feed_repubblica','feed_fattoquotidiano','feed_ilpost','feed_internazionale']},
  {id:'tech',label:'Tecnologia',ids:['feed_hdblog','feed_tomshw','feed_everyeye','feed_smartworld','feed_wired_it','feed_puntoinformatico']},
  {id:'science',label:'Scienza',ids:['feed_lescienze','feed_focus']},
  {id:'other',label:'Altro',ids:['feed_gazzetta','feed_giallozafferano','feed_movieplayer','feed_rollingstone','feed_fumettologica','feed_siviaggia']},
] as const;
const allIds=STARTER_GROUPS.flatMap(g=>[...g.ids]);
const byId=new Map(SUGGESTED_FEEDS.map(f=>[f.id,f]));
export function starterFeedsFor(ids:readonly string[]):Array<Omit<FeedSource,'enabled'>>{
  const selected=new Set(ids);
  return allIds.flatMap(id=>selected.has(id)&&byId.has(id)?[byId.get(id)!]:[]);
}
export function toggleStarterGroup(selected:readonly string[],ids:readonly string[]):string[]{
  const next=new Set(selected);
  const remove=ids.every(id=>next.has(id));
  for(const id of ids)if(remove)next.delete(id);else next.add(id);
  return [...next];
}
export async function verifyStarterFeeds(ids:readonly string[],check:(feeds:Array<Omit<FeedSource,'enabled'>>,force:boolean,signal:AbortSignal)=>Promise<{feedStatuses:FeedFetchStatus[]}>,signal:AbortSignal){
  const feeds=starterFeedsFor(ids);
  if(!feeds.length)return {verified:[],unavailable:[]};
  const result=await check(feeds,true,signal);
  if(signal.aborted)throw new DOMException('Annullato','AbortError');
  const ok=new Set(result.feedStatuses.filter(s=>s.ok).map(s=>s.feedId));
  return {verified:feeds.filter(f=>ok.has(f.id)),unavailable:feeds.filter(f=>!ok.has(f.id))};
}


// Following a site is independent from permission to download or reproduce it.
export async function prepareStarterSelection(ids:readonly string[],check:Parameters<typeof verifyStarterFeeds>[1],signal:AbortSignal){
  if(signal.aborted)throw new DOMException('Annullato','AbortError');
  const feeds=starterFeedsFor(ids);
  const references=feeds.filter(f=>!canFetchEditorialFeed(f.url));
  const eligible=feeds.filter(f=>canFetchEditorialFeed(f.url));
  const {verified,unavailable}=await verifyStarterFeeds(eligible.map(f=>f.id),check,signal);
  if(signal.aborted)throw new DOMException('Annullato','AbortError');
  return {verified,references,unavailable};
}
