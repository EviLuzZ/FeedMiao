import type { UnifiedPlatformFilter, UnifiedCluster } from './unifiedFeed.ts';
export type FeedOrder = 'recent' | 'unread' | 'source';
export interface FeedViewPrefs { platform: UnifiedPlatformFilter; category: string; unreadOnly: boolean; order: FeedOrder }
export const FEED_VIEW_KEY='feedmiao_feed_view_v1';
export const DEFAULT_FEED_VIEW:FeedViewPrefs={platform:'all',category:'Tutti',unreadOnly:false,order:'recent'};
export function sanitizeFeedView(raw:unknown):FeedViewPrefs {
  const v=raw && typeof raw==='object' ? raw as Record<string,unknown> : {};
  return {
    platform:v.platform==='rss'||v.platform==='telegram'||v.platform==='youtube'?v.platform:'all',
    category:typeof v.category==='string'&&v.category.trim()?v.category.trim().slice(0,100):'Tutti',
    unreadOnly:v.unreadOnly===true,
    order:v.order==='unread'||v.order==='source'?v.order:'recent'
  };
}
export function loadFeedView():FeedViewPrefs {
  try{return sanitizeFeedView(JSON.parse(window.localStorage.getItem(FEED_VIEW_KEY)||'null'));}catch{return {...DEFAULT_FEED_VIEW};}
}
export function saveFeedView(value:FeedViewPrefs):void {
  try{window.localStorage.setItem(FEED_VIEW_KEY,JSON.stringify(sanitizeFeedView(value)));}catch{/* storage unavailable */}
}
export function orderFeedClusters(clusters:UnifiedCluster[],order:FeedOrder,read:ReadonlySet<string>):UnifiedCluster[] {
  if(order==='recent')return clusters;
  return [...clusters].sort(order==='unread'
    ?(a,b)=>Number(read.has(a.primary.articleKey))-Number(read.has(b.primary.articleKey))
    :(a,b)=>a.primary.sourceName.localeCompare(b.primary.sourceName,'it',{sensitivity:'base'}));
}
