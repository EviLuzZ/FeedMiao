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
  return canonicalFeedEndpoint(raw).toLowerCase();
}

/** Preserve IDs, categories, favourites and all other source metadata. */
export function withoutFeedFragment<T extends { url: string }>(source: T): T {
  const url = canonicalFeedEndpoint(source.url);
  return url === source.url ? source : {...source, url};
}
