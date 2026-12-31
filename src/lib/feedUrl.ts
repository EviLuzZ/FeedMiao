/** HTTP fragments are client-side navigation markers, not RSS endpoints.
 * Preserve path case, query parameters, and escaped %23 characters verbatim.
 * Deliberately do not use this for article links or reader navigation. */
export function stripFeedUrlFragment(raw: string): string {
  const clean = raw.trim();
  const hash = clean.indexOf('#');
  return hash < 0 ? clean : clean.slice(0, hash).trim();
}

// Correct the previous curated addresses that now returned 403/404 in the
// live RSS checks. Exact allowlist only: never rewrite other user feed URLs.
const UPDATED_FEEDS:Readonly<Record<string,string>> = {
  'https://www.ilpost.it/feed/':'https://www.ilpost.it/feed',
  'https://www.lescienze.it/rss/all/rss2.0.xml':'https://www.lescienze.it/rss',
  'https://www.everyeye.it/news_rss.asp':'https://www.everyeye.it/feed/feed_news_rss.asp',
};
export function canonicalFeedEndpoint(raw:string):string{
  const clean=stripFeedUrlFragment(raw);
  return Object.prototype.hasOwnProperty.call(UPDATED_FEEDS,clean)?UPDATED_FEEDS[clean]:clean;
}
export function feedEndpointKey(raw: string): string {
  const endpoint = canonicalFeedEndpoint(raw);
  try {
    const url = new URL(endpoint);
    // URL normalizes protocol/hostname and default ports, but preserves case in
    // the path and query (including case-sensitive YouTube channel IDs).
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
  } catch { /* Keep malformed legacy values distinct rather than folding them. */ }
  return endpoint;
}

/** Preserve IDs, categories, favourites and all other source metadata. */
export function withoutFeedFragment<T extends { url: string }>(source: T): T {
  const url = canonicalFeedEndpoint(source.url);
  return url === source.url ? source : {...source, url};
}

/** One alternate only for a failing non-root path. Never normalize all slashes:
 * some servers legitimately serve different resources at /feed and /feed/. */
export function alternateFeedSlash(raw:string):string|undefined{
  try {
    const url=new URL(stripFeedUrlFragment(raw));
    if(!['http:','https:'].includes(url.protocol)||url.pathname==='/'||url.username||url.password)return undefined;
    url.pathname=url.pathname.endsWith('/')?url.pathname.slice(0,-1):url.pathname+'/';
    return url.href;
  }catch{return undefined;}
}
export class InvalidRssEndpoint extends Error{}
export async function tryFeedSlash<T>(raw:string,load:(url:string)=>Promise<T>,signal?:AbortSignal):Promise<T>{
  const url=canonicalFeedEndpoint(raw);
  try{return await load(url);}
  catch(error){
    const alt=alternateFeedSlash(url);
    const status=(error as {status?:number}|null)?.status;
    const eligible=error instanceof InvalidRssEndpoint||status===400||status===404||status===410;
    if(!alt||!eligible||signal?.aborted)throw error;
    return load(alt);
  }
}
