import {
  isSafeHttpUrl,
  parseFeedDateToIso,
  sortArticlesByDateDesc,
  type Article,
  type DiscoveredFeed,
  type FeedFetchStatus,
  type FeedSource,
} from '../types/feed';
import { API_BASE_URL, apiUrl } from './api';

interface NativeFetchResponse {
  ok: boolean;
  status?: number;
  finalUrl?: string;
  contentType?: string;
  text?: string;
  error?: string;
}

interface SfogliaNativeGlobal {
  SfogliaNative?: {
    syncSystemBars?: (hex: string, dark: boolean) => void;
    fetchUrl?: (reqId: string, url: string, acceptHeader: string) => void;
    syncWidgetData?: (articlesJson: string, feedsJson: string) => void;
    requestPinWidget?: () => boolean;
    shareBackupFile?: (filename: string, jsonContent: string) => boolean;
  };
  __sfogliaNativeCallback?: (reqId: string, payloadJson: string) => void;
}

interface BatchFeedResponse {
  articles: Article[];
  feedStatuses: FeedFetchStatus[];
  fetchedAt: string;
}

const pendingNativeRequests = new Map<
  string,
  {
    resolve: (res: NativeFetchResponse) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();

const localFeedCache = new Map<
  string,
  { fetchedAt: number; articles: Article[]; siteTitle: string; siteUrl: string; faviconUrl: string }
>();

const LOCAL_CACHE_TTL_MS = 3 * 60 * 1000;
const NATIVE_FETCH_TIMEOUT_MS = 12000;

let nativeReqCounter = 0;

function ensureNativeCallbackInstalled() {
  if (typeof window === 'undefined') return;
  const win = window as unknown as SfogliaNativeGlobal;
  if (win.__sfogliaNativeCallback) return;

  win.__sfogliaNativeCallback = (reqId: string, payloadJson: string) => {
    const entry = pendingNativeRequests.get(reqId);
    if (!entry) return;
    pendingNativeRequests.delete(reqId);
    clearTimeout(entry.timer);
    try {
      const parsed = JSON.parse(payloadJson) as NativeFetchResponse;
      entry.resolve(parsed);
    } catch {
      entry.resolve({
        ok: false,
        error: 'Risposta non valida dal dispositivo.',
      });
    }
  };
}

export function hasNativeAndroidFetcher(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as SfogliaNativeGlobal;
  return typeof win.SfogliaNative?.fetchUrl === 'function';
}

function nativeFetchText(
  url: string,
  acceptHeader: string
): Promise<{ text: string; finalUrl: string; contentType: string }> {
  return new Promise((resolve, reject) => {
    const win = window as unknown as SfogliaNativeGlobal;
    const bridge = win.SfogliaNative;
    if (!bridge || typeof bridge.fetchUrl !== 'function') {
      reject(new Error('Bridge nativo Android non disponibile.'));
      return;
    }

    ensureNativeCallbackInstalled();
    const reqId = `r_${Date.now().toString(36)}_${++nativeReqCounter}`;
    const timer = setTimeout(() => {
      pendingNativeRequests.delete(reqId);
      reject(new Error('Tempo scaduto durante il caricamento del sito.'));
    }, NATIVE_FETCH_TIMEOUT_MS);

    pendingNativeRequests.set(reqId, {
      timer,
      resolve: (res) => {
        if (!res.ok || typeof res.text !== 'string') {
          reject(new Error(res.error || 'Impossibile caricare il sito.'));
          return;
        }
        resolve({
          text: res.text,
          finalUrl: res.finalUrl || url,
          contentType: res.contentType || '',
        });
      },
    });

    try {
      bridge.fetchUrl(reqId, url, acceptHeader);
    } catch (err) {
      pendingNativeRequests.delete(reqId);
      clearTimeout(timer);
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      reject(new Error(`Errore durante la chiamata di rete nativa.${detail}`));
    }
  });
}

function sanitizeHttpUrl(raw?: string | null, baseUrl?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const resolved = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return '';
    return resolved.toString();
  } catch {
    return '';
  }
}

function buildFaviconUrl(siteUrl: string): string {
  try {
    const parsed = new URL(siteUrl);
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=64`;
  } catch {
    return '';
  }
}

function hashKey(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `a_${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

function looksLikeFeedXml(text: string, contentType: string): boolean {
  const lowerCt = contentType.toLowerCase();
  if (lowerCt.includes('rss') || lowerCt.includes('atom') || lowerCt.includes('xml')) {
    return true;
  }
  const head = text.slice(0, 600).trim().toLowerCase();
  return (
    head.includes('<rss') ||
    head.includes('<feed') ||
    head.includes('<rdf:rdf') ||
    head.startsWith('<?xml')
  );
}

function getElementsByLocalName(parent: Element | Document, localName: string): Element[] {
  const target = localName.toLowerCase();
  const out: Element[] = [];
  const all = parent.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    const name = (el.localName || el.tagName || '').toLowerCase();
    const shortName = name.includes(':') ? name.split(':').pop() || name : name;
    if (shortName === target || name === target) {
      out.push(el);
    }
  }
  return out;
}

function getDirectChildText(parent: Element, names: string[]): string {
  const lowered = new Set(names.map((n) => n.toLowerCase()));
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    const tag = (child.tagName || '').toLowerCase();
    const local = (child.localName || tag).toLowerCase();
    if (lowered.has(tag) || lowered.has(local)) {
      const txt = (child.textContent || '').trim();
      if (txt) return txt;
    }
  }
  return '';
}

function extractFeedItemDateIso(item: Element): string {
  const priorityGroups = [
    ['pubdate'],
    ['published'],
    ['dc:date'],
    ['updated'],
    ['date'],
  ];
  for (const group of priorityGroups) {
    const raw = getDirectChildText(item, group);
    if (!raw) continue;
    const iso = parseFeedDateToIso(raw);
    if (iso) return iso;
  }
  return '';
}

function extractAtomLink(entry: Element, baseUrl: string): string {
  const links = getElementsByLocalName(entry, 'link');
  let fallback = '';
  for (const linkEl of links) {
    const href = linkEl.getAttribute('href');
    const rel = (linkEl.getAttribute('rel') || 'alternate').toLowerCase();
    if (href) {
      const safe = sanitizeHttpUrl(href, baseUrl);
      if (!safe) continue;
      if (rel === 'alternate') return safe;
      if (!fallback) fallback = safe;
    } else if (linkEl.textContent) {
      const safe = sanitizeHttpUrl(linkEl.textContent, baseUrl);
      if (safe && !fallback) fallback = safe;
    }
  }
  return fallback;
}

function extractImageAndContent(
  entry: Element,
  rawHtml: string,
  baseUrl: string
): { excerpt: string; paragraphs: string[]; readMinutes: number; imageUrl: string } {
  let imageUrl = '';

  // 1. media:content / media:thumbnail
  const mediaNodes = [
    ...getElementsByLocalName(entry, 'content'),
    ...getElementsByLocalName(entry, 'thumbnail'),
  ];
  for (const node of mediaNodes) {
    const tag = (node.tagName || '').toLowerCase();
    if (!tag.includes('media') && tag !== 'thumbnail') continue;
    const url = node.getAttribute('url');
    const type = (node.getAttribute('type') || '').toLowerCase();
    const medium = (node.getAttribute('medium') || '').toLowerCase();
    if (
      url &&
      (!type || type.startsWith('image/') || medium === 'image' || tag.includes('thumbnail'))
    ) {
      const safe = sanitizeHttpUrl(url, baseUrl);
      if (safe) {
        imageUrl = safe;
        break;
      }
    }
  }

  // 2. enclosure
  if (!imageUrl) {
    const enclosures = getElementsByLocalName(entry, 'enclosure');
    for (const enc of enclosures) {
      const url = enc.getAttribute('url');
      const type = (enc.getAttribute('type') || '').toLowerCase();
      if (
        url &&
        (type.startsWith('image/') || /\.(jpe?g|png|webp|avif|gif)(\?|$)/i.test(url))
      ) {
        const safe = sanitizeHttpUrl(url, baseUrl);
        if (safe) {
          imageUrl = safe;
          break;
        }
      }
    }
  }

  // 3. Parse HTML snippet safely inside detached DOMParser document (never touches live DOM)
  const paragraphs: string[] = [];
  if (rawHtml) {
    const htmlDoc = new DOMParser().parseFromString(rawHtml, 'text/html');

    if (!imageUrl) {
      const imgs = htmlDoc.querySelectorAll('img');
      for (const img of Array.from(imgs)) {
        const src =
          img.getAttribute('src') ||
          img.getAttribute('data-src') ||
          img.getAttribute('data-lazy-src');
        const widthAttr = Number(img.getAttribute('width') || 0);
        if (widthAttr > 0 && widthAttr < 60) continue;
        const candidate = sanitizeHttpUrl(src, baseUrl);
        if (
          candidate &&
          !candidate.includes('pixel') &&
          !candidate.includes('gravatar.com/avatar') &&
          !candidate.includes('feeds.feedburner.com/~r/')
        ) {
          imageUrl = candidate;
          break;
        }
      }
    }

    htmlDoc
      .querySelectorAll('script, style, iframe, noscript, svg, form, button, figure figcaption')
      .forEach((el) => el.remove());

    htmlDoc.querySelectorAll('p, li, blockquote, h2, h3').forEach((el) => {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (text.length >= 25 && !paragraphs.includes(text)) {
        paragraphs.push(text.slice(0, 900));
      }
    });

    if (paragraphs.length === 0) {
      const fallbackText = (htmlDoc.body?.textContent || '').replace(/\s+/g, ' ').trim();
      if (fallbackText.length > 0) {
        paragraphs.push(fallbackText.slice(0, 900));
      }
    }
  }

  const trimmedParagraphs = paragraphs.slice(0, 12);
  const fullText = trimmedParagraphs.join(' ');
  const excerptSource = trimmedParagraphs[0] || '';
  const excerpt =
    excerptSource.length > 220
      ? `${excerptSource.slice(0, 217).trimEnd()}…`
      : excerptSource;

  const wordCount = fullText.split(/\s+/).filter(Boolean).length;
  const readMinutes = Math.max(1, Math.min(25, Math.ceil(wordCount / 190)));

  return { excerpt, paragraphs: trimmedParagraphs, readMinutes, imageUrl };
}

function parseFeedXml(
  xmlText: string,
  finalUrl: string,
  meta: {
    feedId: string;
    sourceName: string;
    siteUrl: string;
    category: string;
    faviconUrl: string;
  }
): {
  articles: Article[];
  siteTitle: string;
  siteUrl: string;
  faviconUrl: string;
  description: string;
} {
  const parser = new DOMParser();
  let doc = parser.parseFromString(xmlText, 'text/xml');
  if (doc.querySelector('parsererror')) {
    const cleanedXml = xmlText.replace(
      /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g,
      '&amp;'
    );
    doc = parser.parseFromString(cleanedXml, 'text/xml');
  }
  if (doc.querySelector('parsererror')) {
    throw new Error('Il feed RSS non contiene XML valido.');
  }

  const rootTag = (doc.documentElement?.localName || doc.documentElement?.tagName || '').toLowerCase();
  const isAtom = rootTag === 'feed';

  const channel = isAtom
    ? doc.documentElement
    : doc.querySelector('channel') || doc.documentElement;

  const parsedFeedTitle = getDirectChildText(channel, ['title']);
  const parsedFeedDescription = getDirectChildText(channel, ['description', 'subtitle']);
  const parsedFeedLink = isAtom
    ? extractAtomLink(channel, finalUrl)
    : sanitizeHttpUrl(getDirectChildText(channel, ['link']), finalUrl);

  const fallbackOrigin = (() => {
    try {
      return new URL(finalUrl).origin;
    } catch {
      return '';
    }
  })();

  const resolvedSiteUrl =
    sanitizeHttpUrl(meta.siteUrl) || parsedFeedLink || fallbackOrigin;
  const resolvedFavicon = meta.faviconUrl || buildFaviconUrl(resolvedSiteUrl);
  const resolvedTitle = (
    meta.sourceName ||
    parsedFeedTitle ||
    (resolvedSiteUrl ? new URL(resolvedSiteUrl).hostname.replace(/^www\./, '') : 'Sito')
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

  const rawItems = isAtom
    ? getElementsByLocalName(doc, 'entry').slice(0, 30)
    : getElementsByLocalName(doc, 'item').slice(0, 30);

  const articles: Article[] = [];

  for (const item of rawItems) {
    const title = getDirectChildText(item, ['title']).replace(/\s+/g, ' ').trim().slice(0, 300);
    const link = isAtom
      ? extractAtomLink(item, resolvedSiteUrl || finalUrl)
      : sanitizeHttpUrl(
          getDirectChildText(item, ['link', 'guid']),
          resolvedSiteUrl || finalUrl
        );

    if (!title || !link || !isSafeHttpUrl(link)) continue;

    const publishedAt = extractFeedItemDateIso(item);

    const rawHtml =
      getDirectChildText(item, ['content:encoded', 'encoded']) ||
      getDirectChildText(item, ['content']) ||
      getDirectChildText(item, ['description', 'summary']);

    const { excerpt, paragraphs, readMinutes, imageUrl } = extractImageAndContent(
      item,
      rawHtml,
      resolvedSiteUrl || finalUrl
    );

    const author = getDirectChildText(item, ['dc:creator', 'creator', 'author'])
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);

    const articleKey = hashKey(`${link.toLowerCase()}::${title.toLowerCase()}`);

    articles.push({
      id: articleKey,
      articleKey,
      feedId: meta.feedId,
      title,
      link,
      sourceName: resolvedTitle,
      sourceUrl: resolvedSiteUrl,
      faviconUrl: resolvedFavicon,
      category: meta.category,
      author,
      publishedAt,
      excerpt,
      paragraphs,
      imageUrl,
      readMinutes,
    });
  }

  const sortedArticles = sortArticlesByDateDesc(articles).slice(0, 14);

  return {
    articles: sortedArticles,
    siteTitle: resolvedTitle,
    siteUrl: resolvedSiteUrl,
    faviconUrl: resolvedFavicon,
    description: parsedFeedDescription.replace(/\s+/g, ' ').trim().slice(0, 220),
  };
}

async function fetchBatchFeedsNatively(
  feeds: Array<Pick<FeedSource, 'id' | 'url' | 'name' | 'siteUrl' | 'category' | 'faviconUrl'>>,
  forceRefresh: boolean
): Promise<BatchFeedResponse> {
  const results = await Promise.allSettled(
    feeds.slice(0, 30).map(async (f) => {
      const cacheKey = f.url.trim();
      const cached = localFeedCache.get(cacheKey);
      if (!forceRefresh && cached && Date.now() - cached.fetchedAt < LOCAL_CACHE_TTL_MS) {
        return {
          feedId: f.id,
          articles: cached.articles.map((art) => ({
            ...art,
            feedId: f.id,
            sourceName: f.name || art.sourceName,
            category: f.category,
            faviconUrl: f.faviconUrl || art.faviconUrl,
          })),
        };
      }

      const { text, finalUrl } = await nativeFetchText(
        f.url,
        'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5'
      );

      const parsed = parseFeedXml(text, finalUrl, {
        feedId: f.id,
        sourceName: f.name,
        siteUrl: f.siteUrl,
        category: f.category,
        faviconUrl: f.faviconUrl,
      });

      if (localFeedCache.has(cacheKey)) {
        localFeedCache.delete(cacheKey);
      }
      localFeedCache.set(cacheKey, {
        fetchedAt: Date.now(),
        articles: parsed.articles,
        siteTitle: parsed.siteTitle,
        siteUrl: parsed.siteUrl,
        faviconUrl: parsed.faviconUrl,
      });
      while (localFeedCache.size > 80) {
        const oldestKey = localFeedCache.keys().next().value;
        if (oldestKey === undefined) break;
        localFeedCache.delete(oldestKey);
      }

      return { feedId: f.id, articles: parsed.articles };
    })
  );

  const allArticles: Article[] = [];
  const feedStatuses: FeedFetchStatus[] = [];

  results.forEach((result, idx) => {
    const feed = feeds[idx];
    if (result.status === 'fulfilled') {
      allArticles.push(...result.value.articles);
      feedStatuses.push({
        feedId: feed.id,
        ok: true,
        count: result.value.articles.length,
      });
    } else {
      const errMsg =
        result.reason instanceof Error
          ? result.reason.message
          : 'Errore caricamento feed.';
      feedStatuses.push({
        feedId: feed.id,
        ok: false,
        count: 0,
        error: errMsg,
      });
    }
  });

  const seen = new Set<string>();
  const deduped = allArticles.filter((a) => {
    if (seen.has(a.articleKey)) return false;
    seen.add(a.articleKey);
    return true;
  });

  const sorted = sortArticlesByDateDesc(deduped);

  return {
    articles: sorted.slice(0, 80),
    feedStatuses,
    fetchedAt: new Date().toISOString(),
  };
}

async function discoverFeedNatively(rawUrl: string): Promise<DiscoveredFeed> {
  const normalized = /^https?:\/\//i.test(rawUrl.trim())
    ? rawUrl.trim()
    : `https://${rawUrl.trim()}`;

  const { text, finalUrl, contentType } = await nativeFetchText(
    normalized,
    'application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.5'
  );

  const buildResult = (feedUrl: string, xmlText: string): DiscoveredFeed => {
    const parsed = parseFeedXml(xmlText, feedUrl, {
      feedId: 'discover',
      sourceName: '',
      siteUrl: '',
      category: 'Notizie',
      faviconUrl: '',
    });
    return {
      feedUrl,
      siteUrl: parsed.siteUrl,
      name: parsed.siteTitle,
      description: parsed.description,
      faviconUrl: parsed.faviconUrl,
      sampleCount: parsed.articles.length,
      sampleTitle: parsed.articles[0]?.title || '',
    };
  };

  if (looksLikeFeedXml(text, contentType)) {
    return buildResult(finalUrl, text);
  }

  const htmlDoc = new DOMParser().parseFromString(text, 'text/html');
  const candidates: string[] = [];

  htmlDoc
    .querySelectorAll(
      'link[rel*="alternate"][type*="rss"], link[rel*="alternate"][type*="atom"], link[rel*="alternate"][type*="xml"]'
    )
    .forEach((el) => {
      const href = el.getAttribute('href');
      const safe = sanitizeHttpUrl(href, finalUrl);
      if (safe && !candidates.includes(safe)) {
        candidates.push(safe);
      }
    });

  const origin = new URL(finalUrl).origin;
  for (const suffix of ['/feed', '/rss', '/rss.xml', '/feed.xml', '/atom.xml', '/index.xml']) {
    const fallback = `${origin}${suffix}`;
    if (!candidates.includes(fallback)) {
      candidates.push(fallback);
    }
  }

  try {
    return await Promise.any(
      candidates.slice(0, 7).map(async (candidateUrl) => {
        const res = await nativeFetchText(
          candidateUrl,
          'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5'
        );
        if (!looksLikeFeedXml(res.text, res.contentType)) {
          throw new Error('Non è un feed XML.');
        }
        return buildResult(res.finalUrl, res.text);
      })
    );
  } catch {
    throw new Error(
      'Nessun feed RSS/Atom trovato automaticamente su questo sito. Prova a incollare l’URL diretto del feed (es. /feed o /rss.xml).'
    );
  }
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    throw new Error('NON_JSON_RESPONSE');
  }
  return (await res.json()) as T;
}

export async function fetchBatchFeeds(
  feeds: Array<Pick<FeedSource, 'id' | 'url' | 'name' | 'siteUrl' | 'category' | 'faviconUrl'>>,
  forceRefresh: boolean,
  signal?: AbortSignal
): Promise<BatchFeedResponse> {
  // On standalone Android APK (no remote API_BASE_URL configured), fetch directly on-device
  if (hasNativeAndroidFetcher() && !API_BASE_URL) {
    return fetchBatchFeedsNatively(feeds, forceRefresh);
  }

  try {
    const res = await fetch(apiUrl('/api/rss/batch'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ feeds, forceRefresh }),
    });
    const data = await parseJsonOrThrow<BatchFeedResponse & { error?: string }>(res);
    if (!res.ok) {
      throw new Error(data.error || 'Impossibile aggiornare i feed RSS.');
    }
    return {
      ...data,
      articles: Array.isArray(data.articles)
        ? sortArticlesByDateDesc(data.articles)
        : [],
    };
  } catch (err) {
    if (signal?.aborted) throw err;
    if (err instanceof Error && err.message === 'NON_JSON_RESPONSE') {
      if (hasNativeAndroidFetcher()) {
        return fetchBatchFeedsNatively(feeds, forceRefresh);
      }
      throw new Error(
        'Il server RSS non è raggiungibile in questo momento. Aggiorna l’app o riprova più tardi.'
      );
    }
    throw err;
  }
}

export async function discoverFeed(rawUrl: string): Promise<DiscoveredFeed> {
  if (hasNativeAndroidFetcher() && !API_BASE_URL) {
    return discoverFeedNatively(rawUrl);
  }

  try {
    const res = await fetch(apiUrl('/api/rss/discover'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: rawUrl }),
    });
    const data = await parseJsonOrThrow<DiscoveredFeed & { error?: string }>(res);
    if (!res.ok) {
      throw new Error(data.error || 'Impossibile trovare un feed RSS su questo sito.');
    }
    return data;
  } catch (err) {
    if (err instanceof Error && err.message === 'NON_JSON_RESPONSE') {
      if (hasNativeAndroidFetcher()) {
        return discoverFeedNatively(rawUrl);
      }
      throw new Error(
        'Impossibile analizzare automaticamente il sito. Puoi comunque aggiungerlo manualmente qui sotto.'
      );
    }
    throw err;
  }
}

export function syncNativeWidget(articles: Article[], feeds: FeedSource[]): void {
  if (typeof window === 'undefined') return;
  try {
    const win = window as unknown as SfogliaNativeGlobal;
    const bridge = win.SfogliaNative;
    if (!bridge || typeof bridge.syncWidgetData !== 'function') return;

    const compactArticles = sortArticlesByDateDesc(articles)
      .slice(0, 25)
      .map((a) => ({
        title: a.title,
        link: a.link,
        sourceName: a.sourceName,
        category: a.category || '',
        imageUrl: a.imageUrl || '',
        publishedAt: a.publishedAt,
        excerpt: a.excerpt,
      }));

    const enabledFeedSources = feeds
      .filter((f) => f.enabled)
      .slice(0, 20)
      .map((f) => ({
        name: f.name,
        url: f.url,
        category: f.category || '',
      }));

    bridge.syncWidgetData(JSON.stringify(compactArticles), JSON.stringify(enabledFeedSources));
  } catch {
    // Ignore when running outside the Android wrapper
  }
}

export function canPinNativeWidget(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as SfogliaNativeGlobal;
  return typeof win.SfogliaNative?.requestPinWidget === 'function';
}

export function requestPinNativeWidget(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const win = window as unknown as SfogliaNativeGlobal;
    return Boolean(win.SfogliaNative?.requestPinWidget?.());
  } catch {
    return false;
  }
}

export function shareNativeBackupFile(filename: string, jsonContent: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const win = window as unknown as SfogliaNativeGlobal;
    const bridge = win.SfogliaNative;
    if (!bridge || typeof bridge.shareBackupFile !== 'function') return false;
    return Boolean(bridge.shareBackupFile(filename, jsonContent));
  } catch {
    return false;
  }
}
