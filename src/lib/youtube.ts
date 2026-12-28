import type { Article, FeedSource, FeedFetchStatus } from '../types/feed';

export interface YouTubeVideoItem {
  videoId: string;
  channelId: string;
  channelTitle: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  publishedAt: string;
  url: string;
}

export type SuggestedYouTubeGroup = 'Podcast' | 'Attualità' | 'Scienza & Cultura';

export interface SuggestedYouTubeChannel {
  channelId: string;
  handle: string;
  name: string;
  description: string;
  group: SuggestedYouTubeGroup;
  feedUrl: string;
  siteUrl: string;
}

export const SUGGESTED_YOUTUBE_GROUPS: readonly SuggestedYouTubeGroup[] = [
  'Podcast',
  'Attualità',
  'Scienza & Cultura',
];

function makeSuggested(
  channelId: string,
  handle: string,
  name: string,
  description: string,
  group: SuggestedYouTubeGroup
): SuggestedYouTubeChannel {
  return {
    channelId,
    handle,
    name,
    description,
    group,
    feedUrl: `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`,
    siteUrl: `https://www.youtube.com/${handle}`,
  };
}

// Verified live YouTube RSS feeds (channel_id checked against youtube.com/feeds/videos.xml)
export const SUGGESTED_YOUTUBE_CHANNELS: readonly SuggestedYouTubeChannel[] = [
  makeSuggested(
    'UC0Ku9Mx_Q6MYrnrLpv5R-KA',
    '@bsmt_basement',
    'Passa dal BSMT',
    'Lunghe interviste e chiacchierate con Gianluca Gazzoli',
    'Podcast'
  ),
  makeSuggested(
    'UCXuc_HVyuWFoWQa1zyyuqJw',
    '@OneMoreTimePodcast',
    'One More Time',
    'Storie di vita e ospiti italiani con Luca Casadei',
    'Podcast'
  ),
  makeSuggested(
    'UCvbLX67F72gQBrqE4IX5yGA',
    '@tintoriapodcast',
    'Tintoria Podcast',
    'Comicità e interviste con Daniele Tinti e Stefano Rapone',
    'Podcast'
  ),
  makeSuggested(
    'UCY99TnBJ8xyat2lpeN_hcEA',
    '@Pulp_podcast',
    'Pulp Podcast',
    'Talk, attualità e ospiti con Fedez e Davide Marra',
    'Podcast'
  ),
  makeSuggested(
    'UCjFcu9AcbSw_0iLoXcb1y7Q',
    '@cachemirepodcast',
    'Cachemire Podcast',
    'Comedy talk con Edoardo Ferrario e Luca Ravenna',
    'Podcast'
  ),
  makeSuggested(
    'UCsYN70T0gqR5U_xmWnZKcTQ',
    '@choramedia',
    'Chora Media',
    'Inchieste, serie originali e rassegne audio-video',
    'Podcast'
  ),
  makeSuggested(
    'UCg7mcZKjupbLdsuiMBVTuDw',
    '@MuschioSelvaggio1',
    'Muschio Selvaggio',
    'Puntate e ospiti tra cultura, società e spettacolo',
    'Podcast'
  ),
  makeSuggested(
    'UC4V3oCikXeSqYQr0hBMARwg',
    '@breakingitaly',
    'Breaking Italy',
    'Notizie italiane e internazionali spiegate ogni giorno',
    'Attualità'
  ),
  makeSuggested(
    'UCGe1EHmk2SHt9fnpIRchvqg',
    '@IlPostVideo',
    'Il Post',
    'Video, approfondimenti, Indagini e Wilson',
    'Attualità'
  ),
  makeSuggested(
    'UCx7EWheHmjCW3vX8K2d09vg',
    '@geopop',
    'Geopop',
    'Scienza, ingegneria e mondo contemporaneo spiegati semplice',
    'Scienza & Cultura'
  ),
  makeSuggested(
    'UCRCWJCFoZUvkkWzIqzfBy6g',
    '@NovaLectio',
    'Nova Lectio',
    'Geopolitica, storia e grandi eventi raccontati in video',
    'Scienza & Cultura'
  ),
  makeSuggested(
    'UCH-y44M0pvwaZx2rTq0rJoQ',
    '@BarbascuraX',
    'Barbascura X',
    'Divulgazione scientifica e natura raccontate con ironia',
    'Scienza & Cultura'
  ),
];

export function isYouTubeUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  return /(^|\/\/)(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(rawUrl);
}

export function isYouTubeFeed(feed: Pick<FeedSource, 'url' | 'siteUrl'>): boolean {
  return isYouTubeUrl(feed.url) || isYouTubeUrl(feed.siteUrl);
}

const LS_YT_VIDEOS_CACHE = 'feedmiao_youtube_videos_cache_v1';
const MAX_CACHED_YT_VIDEOS = 120;

export function loadCachedYouTubeVideos(): YouTubeVideoItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_YT_VIDEOS_CACHE);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (v): v is YouTubeVideoItem =>
          Boolean(
            v &&
              typeof v === 'object' &&
              typeof (v as YouTubeVideoItem).videoId === 'string' &&
              typeof (v as YouTubeVideoItem).title === 'string' &&
              typeof (v as YouTubeVideoItem).url === 'string'
          )
      )
      .slice(0, MAX_CACHED_YT_VIDEOS);
  } catch {
    return [];
  }
}

export function saveCachedYouTubeVideos(videos: readonly YouTubeVideoItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LS_YT_VIDEOS_CACHE,
      JSON.stringify(videos.slice(0, MAX_CACHED_YT_VIDEOS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function failedYouTubeChannels(enabledIds:readonly string[],statuses:readonly FeedFetchStatus[]):FeedFetchStatus[]{
  const byId=new Map(statuses.map(s=>[s.feedId,s]));
  return enabledIds.flatMap(feedId=>{
    const status=byId.get(feedId);
    return status?.ok?[]:[status??{feedId,ok:false,count:0,error:'Risposta del canale non disponibile.'}];
  });
}
export function shouldRetryYouTube(error:string|undefined):boolean{
  return /\bHTTP\s+5\d{2}\b|timeout|timed? out|tempo scaduto/i.test(error??'');
}
/** Replace successful channels, retain the last cached videos on transient errors. */
export function mergeYouTubeVideos(cached: YouTubeVideoItem[], articles: readonly Article[], enabledIds: readonly string[], failedIds: readonly string[]): YouTubeVideoItem[] {
  const enabled = new Set(enabledIds), failed = new Set(failedIds);
  const result = new Map<string,YouTubeVideoItem>();
  const previous=new Map(cached.map(v=>[v.videoId,v]));
  for (const video of cached) {
    if (enabled.has(video.channelId) && failed.has(video.channelId)) result.set(video.videoId,video);
  }
  for (const art of articles) {
    if (!enabled.has(art.feedId)) continue;
    const match = art.link.match(/[?&]v=([a-zA-Z0-9_-]{6,20})|youtu\.be\/([a-zA-Z0-9_-]{6,20})/);
    const id = match?.[1] || match?.[2] || art.articleKey;
    const fresh={
      videoId:id, channelId:art.feedId, channelTitle:art.sourceName,
      title:art.title, description:art.excerpt,
      thumbnailUrl:art.imageUrl || (match ? `https://i.ytimg.com/vi/${encodeURIComponent(id)}/hqdefault.jpg` : ''),
      publishedAt:art.publishedAt, url:art.link,
    };
    const old=previous.get(id);
    result.set(id,old&&(Object.keys(fresh) as Array<keyof YouTubeVideoItem>).every(key=>old[key]===fresh[key])?old:fresh);
  }
  const next=[...result.values()].sort((a,b)=>(Date.parse(b.publishedAt)||0)-(Date.parse(a.publishedAt)||0)).slice(0,MAX_CACHED_YT_VIDEOS);
  return next.length===cached.length&&next.every((v,i)=>v===cached[i])?cached:next;
}
