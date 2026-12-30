import {clusterSimilarArticles} from './readerTools.ts';
import type {Article} from '../types/feed.ts';
import type {NewsPlatform} from './dashboardPrefs.ts';

export type UnifiedPlatformFilter='all'|NewsPlatform;
export interface UnifiedCluster {primary:Article; platform:NewsPlatform; related:Article[]}
export interface UnifiedFeedModel {clusters:UnifiedCluster[]; unreadKeys:string[]}
export const NO_READ_FILTER:ReadonlySet<string>=new Set<string>();
export const EMPTY_FEED_MODEL:UnifiedFeedModel={clusters:[],unreadKeys:[]};

export function buildUnifiedFeed(
  sources:Record<NewsPlatform,readonly Article[]>,
  opts:{platform:UnifiedPlatformFilter; sourceId:string|null; dismissedReadKeys?:ReadonlySet<string>; category:string; unreadOnly:boolean; groupDuplicates:boolean; showTelegram:boolean; showYouTube:boolean},
  readKeys:ReadonlySet<string>
):UnifiedFeedModel {
  const platform=(opts.platform==='telegram'&&!opts.showTelegram)||(opts.platform==='youtube'&&!opts.showYouTube)?'all':opts.platform;
  const items:Array<{article:Article;platform:NewsPlatform;ts:number}>=[], seen=new Set<string>();
  for (const kind of ['rss','telegram','youtube'] as const) {
    if (platform!=='all'&&platform!==kind) continue;
    if ((kind==='telegram'&&!opts.showTelegram)||(kind==='youtube'&&!opts.showYouTube)) continue;
    for(const article of sources[kind]) {
      if(opts.sourceId&&article.feedId!==opts.sourceId)continue;
      if(opts.dismissedReadKeys?.has(article.articleKey))continue;
      if(kind==='rss'&&opts.category!=='Tutti'&&article.category!==opts.category)continue;
      if(opts.unreadOnly&&readKeys.has(article.articleKey))continue;
      const key=article.link||article.articleKey;
      if(seen.has(key))continue;
      seen.add(key);
      items.push({article,platform:kind,ts:Date.parse(article.publishedAt)||0});
    }
  }
  items.sort((a,b)=>b.ts-a.ts);
  const unreadKeys=items.filter(i=>!readKeys.has(i.article.articleKey)).map(i=>i.article.articleKey);
  if(!opts.groupDuplicates) return {clusters:items.map(i=>({primary:i.article,platform:i.platform,related:[]})),unreadKeys};
  const platforms=new Map(items.map(i=>[i.article,i.platform]));
  return {clusters:clusterSimilarArticles(items.map(i=>i.article)).map(c=>({...c,platform:platforms.get(c.primary)??'rss'})),unreadKeys};
}
