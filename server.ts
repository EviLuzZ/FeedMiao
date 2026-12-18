import express from 'express';
import dns from 'node:dns/promises';
import net from 'node:net';
import path from 'node:path';
import crypto from 'node:crypto';
import Parser from 'rss-parser';
import * as cheerio from 'cheerio';
import { createServer as createViteServer } from 'vite';

const PORT = 3000;
const FETCH_TIMEOUT_MS = 8000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_REDIRECTS = 3;
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes
const OG_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_FEED_CACHE_ENTRIES = 150;
const MAX_OG_CACHE_ENTRIES = 300;
const MAX_BATCH_FEEDS = 30;
const USER_AGENT =
  'SfogliaRSSReader/1.0 (+https://sfoglia.app; RSS/Atom Feed Fetcher)';

type CustomRssItem = {
  'media:content'?:
    | { $?: { url?: string; medium?: string; type?: string } }
    | Array<{ $?: { url?: string; medium?: string; type?: string } }>;
  'media:thumbnail'?:
    | { $?: { url?: string } }
    | Array<{ $?: { url?: string } }>;
  'content:encoded'?: string;
  'dc:creator'?: string;
  'dc:date'?: string;
  published?: string;
  updated?: string;
  author?: string;
  creator?: string;
  summary?: string;
  content?: string;
  contentSnippet?: string;
  enclosure?: { url?: string; type?: string };
  itunes?: { image?: string };
};

const rssParser = new Parser<Record<string, unknown>, CustomRssItem>({
  customFields: {
    item: [
      ['media:content', 'media:content'],
      ['media:thumbnail', 'media:thumbnail'],
      ['content:encoded', 'content:encoded'],
      ['dc:creator', 'dc:creator'],
      ['dc:date', 'dc:date'],
      ['published', 'published'],
      ['updated', 'updated'],
    ],
  },
});

interface ParsedArticle {
  id: string;
  articleKey: string;
  feedId: string;
  title: string;
  link: string;
  sourceName: string;
  sourceUrl: string;
  faviconUrl: string;
  category: string;
  author: string;
  publishedAt: string;
  excerpt: string;
  paragraphs: string[];
  imageUrl: string;
  readMinutes: number;
}

interface FeedCacheEntry {
  fetchedAt: number;
  articles: ParsedArticle[];
  siteTitle: string;
  siteUrl: string;
  faviconUrl: string;
}

const feedCache = new Map<string, FeedCacheEntry>();
const inFlightFeeds = new Map<string, Promise<FeedCacheEntry>>();
const ogImageCache = new Map<string, { url: string; fetchedAt: number }>();

function setBoundedCache<T extends { fetchedAt: number }>(
  cache: Map<string, T>,
  key: string,
  value: T,
  maxSize: number,
  ttlMs: number
) {
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, value);
  if (cache.size <= maxSize) return;

  const now = Date.now();
  for (const [k, entry] of cache.entries()) {
    if (now - entry.fetchedAt >= ttlMs) {
      cache.delete(k);
    }
    if (cache.size <= maxSize) return;
  }

  while (cache.size > maxSize) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

// --- SSRF Protection Helpers ---

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 192 && b === 0 && parts[2] === 0) return true;
  if (a === 192 && b === 0 && parts[2] === 2) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (
    normalized === '::' ||
    normalized === '::1' ||
    normalized === '0:0:0:0:0:0:0:0' ||
    normalized === '0:0:0:0:0:0:0:1'
  ) {
    return true;
  }
  if (normalized.startsWith('::ffff:')) {
    const mappedV4 = normalized.slice(7);
    if (net.isIPv4(mappedV4)) {
      return isBlockedIpv4(mappedV4);
    }
    return true;
  }
  if (normalized.startsWith('64:ff9b:')) return true; // NAT64 IPv4-embedded prefix
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
  if (
    normalized.startsWith('fe8') ||
    normalized.startsWith('fe9') ||
    normalized.startsWith('fea') ||
    normalized.startsWith('feb')
  ) {
    return true; // link-local fe80::/10
  }
  if (normalized.startsWith('ff')) return true; // multicast
  return false;
}

function isBlockedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version === 6) return isBlockedIpv6(ip);
  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === 'metadata.google.internal' ||
    lower === 'metadata'
  ) {
    return true;
  }
  const stripped = lower.startsWith('[') && lower.endsWith(']') ? lower.slice(1, -1) : lower;
  if (net.isIP(stripped)) {
    return isBlockedIp(stripped);
  }
  return false;
}

async function validateExternalUrl(rawUrl: string): Promise<URL> {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0 || rawUrl.length > 1000) {
    throw new Error('URL non valido.');
  }
  let candidate = rawUrl.trim();
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Formato URL non valido.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Sono consentiti solo indirizzi HTTP e HTTPS.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URL con credenziali non consentito.');
  }
  if (parsed.port && !['80', '443', ''].includes(parsed.port)) {
    throw new Error('Porta non standard non consentita.');
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error('Indirizzo host non consentito.');
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(parsed.hostname, { all: true });
  } catch {
    throw new Error('Impossibile risolvere il dominio indicato.');
  }

  if (!records.length) {
    throw new Error('Nessun indirizzo pubblico trovato per il dominio.');
  }
  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new Error('Indirizzo di rete privato o non pubblico bloccato.');
    }
  }

  return parsed;
}

async function safeFetchText(
  initialUrl: string,
  acceptHeader: string
): Promise<{ text: string; finalUrl: string; contentType: string }> {
  let currentUrl = (await validateExternalUrl(initialUrl)).toString();

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: acceptHeader,
          'Accept-Language': 'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      if (err instanceof Error && err.name === 'AbortError') {
        throw new Error('Timeout durante il caricamento del sito.');
      }
      throw new Error('Impossibile contattare il sito richiesto.');
    }

    if (response.status >= 300 && response.status < 400) {
      clearTimeout(timer);
      await response.body?.cancel().catch(() => {});
      const location = response.headers.get('location');
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error('Troppi reindirizzamenti dal sito.');
      }
      const resolvedNext = new URL(location, currentUrl).toString();
      currentUrl = (await validateExternalUrl(resolvedNext)).toString();
      continue;
    }

    if (!response.ok) {
      clearTimeout(timer);
      await response.body?.cancel().catch(() => {});
      throw new Error(`Il sito ha risposto con stato HTTP ${response.status}.`);
    }

    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader && Number(contentLengthHeader) > MAX_RESPONSE_BYTES) {
      clearTimeout(timer);
      await response.body?.cancel().catch(() => {});
      throw new Error('Il contenuto del feed supera il limite consentito.');
    }

    try {
      const reader = response.body?.getReader();
      if (!reader) {
        clearTimeout(timer);
        return {
          text: '',
          finalUrl: currentUrl,
          contentType: response.headers.get('content-type') || '',
        };
      }
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          totalBytes += value.byteLength;
          if (totalBytes > MAX_RESPONSE_BYTES) {
            await reader.cancel();
            throw new Error('Il contenuto del feed supera il limite consentito.');
          }
          chunks.push(value);
        }
      }
      clearTimeout(timer);
      const buffer = Buffer.concat(chunks);
      return {
        text: buffer.toString('utf-8'),
        finalUrl: currentUrl,
        contentType: response.headers.get('content-type') || '',
      };
    } catch (err) {
      clearTimeout(timer);
      throw err;
    }
  }

  throw new Error('Impossibile completare la richiesta.');
}

// --- Sanitization & Content Extraction Helpers ---

function sanitizeHttpUrl(raw: string | undefined | null, baseUrl?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('javascript:')) {
    return '';
  }
  try {
    const resolved = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return '';
    }
    return resolved.toString().slice(0, 1200);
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

function makeArticleKey(link: string, title: string): string {
  const hash = crypto
    .createHash('sha256')
    .update(`${link}|${title}`)
    .digest('hex')
    .slice(0, 24);
  return `art_${hash}`;
}

const SERVER_TZ_OFFSET_MAP: Record<string, string> = {
  UT: '+0000',
  UTC: '+0000',
  GMT: '+0000',
  WET: '+0000',
  WEST: '+0100',
  BST: '+0100',
  CET: '+0100',
  CEST: '+0200',
  EET: '+0200',
  EEST: '+0300',
  EST: '-0500',
  EDT: '-0400',
  CST: '-0600',
  CDT: '-0500',
  MST: '-0700',
  MDT: '-0600',
  PST: '-0800',
  PDT: '-0700',
};

const SERVER_IT_MONTH_TO_EN: Record<string, string> = {
  gennaio: 'Jan',
  gen: 'Jan',
  febbraio: 'Feb',
  feb: 'Feb',
  marzo: 'Mar',
  mar: 'Mar',
  aprile: 'Apr',
  apr: 'Apr',
  maggio: 'May',
  mag: 'May',
  giugno: 'Jun',
  giu: 'Jun',
  luglio: 'Jul',
  lug: 'Jul',
  agosto: 'Aug',
  ago: 'Aug',
  settembre: 'Sep',
  set: 'Sep',
  ottobre: 'Oct',
  ott: 'Oct',
  novembre: 'Nov',
  nov: 'Nov',
  dicembre: 'Dec',
  dic: 'Dec',
};

function parseFeedDateToIso(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  let candidate = raw.replace(/\s+/g, ' ').trim();
  if (!candidate) return '';

  const tryParse = (str: string): string => {
    const ms = Date.parse(str);
    if (!Number.isFinite(ms)) return '';
    const year = new Date(ms).getUTCFullYear();
    if (year < 1990 || year > 2100) return '';
    return new Date(ms).toISOString();
  };

  const direct = tryParse(candidate);
  if (direct) return direct;

  candidate = candidate.replace(
    /\b(UTC|GMT|UT|WET|WEST|BST|CET|CEST|EET|EEST|EST|EDT|CST|CDT|MST|MDT|PST|PDT)\b$/i,
    (m) => SERVER_TZ_OFFSET_MAP[m.toUpperCase()] || m
  );
  candidate = candidate.replace(
    /^(?:lun(?:ed[iì])?|mar(?:ted[iì])?|mer(?:coled[iì])?|gio(?:ved[iì])?|ven(?:erd[iì])?|sab(?:ato)?|dom(?:enica)?)\.?,?\s+/i,
    ''
  );
  candidate = candidate.replace(
    /\b(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre|gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic)\b/gi,
    (m) => SERVER_IT_MONTH_TO_EN[m.toLowerCase()] || m
  );

  const normalized = tryParse(candidate);
  if (normalized) return normalized;

  const sqlMatch = candidate.match(
    /^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?)(?:\s*([+-]\d{2}:?\d{2}|Z))?$/i
  );
  if (sqlMatch) {
    const tz = sqlMatch[3]
      ? sqlMatch[3].replace(/^([+-]\d{2})(\d{2})$/, '$1:$2')
      : '';
    const parsedSql = tryParse(`${sqlMatch[1]}T${sqlMatch[2]}${tz}`);
    if (parsedSql) return parsedSql;
  }

  const euMatch = candidate.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (euMatch) {
    const day = Number(euMatch[1]);
    const month = Number(euMatch[2]);
    const year = Number(euMatch[3]);
    const hour = euMatch[4] ? Number(euMatch[4]) : 0;
    const min = euMatch[5] ? Number(euMatch[5]) : 0;
    const sec = euMatch[6] ? Number(euMatch[6]) : 0;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const dt = new Date(year, month - 1, day, hour, min, sec);
      if (!Number.isNaN(dt.getTime())) {
        return dt.toISOString();
      }
    }
  }

  return '';
}

function getArticleTimestamp(publishedAt?: string | null): number {
  if (!publishedAt) return 0;
  const ms = Date.parse(publishedAt);
  return Number.isFinite(ms) ? ms : 0;
}

function extractImageFromItem(
  item: Parser.Item & CustomRssItem,
  baseUrl: string,
  parsedHtml?: cheerio.CheerioAPI | null
): string {
  // 1. media:content
  const mediaContent = item['media:content'];
  if (Array.isArray(mediaContent)) {
    for (const entry of mediaContent) {
      const candidate = sanitizeHttpUrl(entry?.$?.url, baseUrl);
      if (candidate && (!entry?.$?.medium || entry.$.medium === 'image')) {
        return candidate;
      }
    }
  } else if (mediaContent?.$?.url) {
    const candidate = sanitizeHttpUrl(mediaContent.$.url, baseUrl);
    if (candidate) return candidate;
  }

  // 2. media:thumbnail
  const mediaThumb = item['media:thumbnail'];
  if (Array.isArray(mediaThumb)) {
    for (const entry of mediaThumb) {
      const candidate = sanitizeHttpUrl(entry?.$?.url, baseUrl);
      if (candidate) return candidate;
    }
  } else if (mediaThumb?.$?.url) {
    const candidate = sanitizeHttpUrl(mediaThumb.$.url, baseUrl);
    if (candidate) return candidate;
  }

  // 3. enclosure
  if (item.enclosure?.url) {
    const type = item.enclosure.type || '';
    if (!type || type.startsWith('image/')) {
      const candidate = sanitizeHttpUrl(item.enclosure.url, baseUrl);
      if (candidate) return candidate;
    }
  }

  // 4. itunes:image
  if (item.itunes?.image) {
    const candidate = sanitizeHttpUrl(item.itunes.image, baseUrl);
    if (candidate) return candidate;
  }

  // 5. First meaningful <img> in already-parsed HTML content
  if (parsedHtml) {
    const imgs = parsedHtml('img').toArray();
    for (const imgEl of imgs) {
      const src =
        parsedHtml(imgEl).attr('src') ||
        parsedHtml(imgEl).attr('data-src') ||
        parsedHtml(imgEl).attr('data-lazy-src');
      const widthAttr = Number(parsedHtml(imgEl).attr('width') || 0);
      if (widthAttr > 0 && widthAttr < 60) continue; // skip tracking pixels
      const candidate = sanitizeHttpUrl(src, baseUrl);
      if (
        candidate &&
        !candidate.includes('pixel') &&
        !candidate.includes('gravatar.com/avatar') &&
        !candidate.includes('feeds.feedburner.com/~r/')
      ) {
        return candidate;
      }
    }
  }

  return '';
}

function extractItemContentAndImage(
  item: Parser.Item & CustomRssItem,
  baseUrl: string
): { excerpt: string; paragraphs: string[]; readMinutes: number; imageUrl: string } {
  const rawHtml = item['content:encoded'] || item.content || item.summary || '';
  const $ = rawHtml ? cheerio.load(rawHtml) : null;

  // Extract image before stripping elements from DOM
  const imageUrl = extractImageFromItem(item, baseUrl, $);

  const paragraphs: string[] = [];
  if ($) {
    $('script, style, iframe, noscript, svg, form, button, figure figcaption').remove();

    $('p, li, blockquote, h2, h3').each((_, el) => {
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (text.length >= 25 && !paragraphs.includes(text)) {
        paragraphs.push(text.slice(0, 900));
      }
    });

    if (paragraphs.length === 0) {
      const fallbackText = $.root().text().replace(/\s+/g, ' ').trim();
      if (fallbackText.length > 0) {
        paragraphs.push(fallbackText.slice(0, 900));
      }
    }
  }

  if (paragraphs.length === 0 && item.contentSnippet) {
    const clean = item.contentSnippet.replace(/\s+/g, ' ').trim();
    if (clean) paragraphs.push(clean.slice(0, 900));
  }

  const trimmedParagraphs = paragraphs.slice(0, 12);
  const fullText = trimmedParagraphs.join(' ');
  const excerptSource = trimmedParagraphs[0] || item.contentSnippet || '';
  const excerpt =
    excerptSource.length > 220
      ? `${excerptSource.slice(0, 217).trimEnd()}…`
      : excerptSource;

  const wordCount = fullText.split(/\s+/).filter(Boolean).length;
  const readMinutes = Math.max(1, Math.min(25, Math.ceil(wordCount / 190)));

  return { excerpt, paragraphs: trimmedParagraphs, readMinutes, imageUrl };
}

function looksLikeFeedXml(text: string, contentType: string): boolean {
  const lowerCt = contentType.toLowerCase();
  if (
    lowerCt.includes('rss') ||
    lowerCt.includes('atom') ||
    lowerCt.includes('xml')
  ) {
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

function attachFeedMetadata(
  entry: FeedCacheEntry,
  feedId: string,
  sourceName: string,
  category: string,
  faviconUrl: string
): FeedCacheEntry {
  return {
    ...entry,
    articles: entry.articles.map((art) => ({
      ...art,
      feedId,
      sourceName: sourceName || art.sourceName,
      category,
      faviconUrl: faviconUrl || art.faviconUrl,
    })),
  };
}

async function fetchAndParseFeed(
  feedId: string,
  feedUrl: string,
  sourceName: string,
  siteUrl: string,
  category: string,
  faviconUrl: string,
  bypassCache: boolean
): Promise<FeedCacheEntry> {
  const cacheKey = feedUrl.trim();
  const cached = feedCache.get(cacheKey);
  if (!bypassCache && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return attachFeedMetadata(cached, feedId, sourceName, category, faviconUrl);
  }

  let pending = !bypassCache ? inFlightFeeds.get(cacheKey) : undefined;
  if (!pending) {
    pending = (async () => {
      const { text, finalUrl } = await safeFetchText(
        feedUrl,
        'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5'
      );

      const parsed = await rssParser.parseString(text);
      const resolvedSiteUrl =
        sanitizeHttpUrl(siteUrl) ||
        sanitizeHttpUrl(parsed.link) ||
        new URL(finalUrl).origin;
      const resolvedFavicon = faviconUrl || buildFaviconUrl(resolvedSiteUrl);
      const resolvedTitle = (
        sourceName ||
        parsed.title ||
        new URL(resolvedSiteUrl).hostname
      )
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);

      const items = (parsed.items || []).slice(0, 30);
      const articles: ParsedArticle[] = [];

      for (const rawItem of items) {
        const item = rawItem as Parser.Item & CustomRssItem;
        const title = (item.title || '').replace(/\s+/g, ' ').trim().slice(0, 300);
        const link = sanitizeHttpUrl(item.link || item.guid, resolvedSiteUrl);
        if (!title || !link) continue;

        let publishedAt = '';
        for (const cand of [
          item.pubDate,
          item.published,
          item['dc:date'],
          item.isoDate,
          item.updated,
        ]) {
          const iso = parseFeedDateToIso(cand);
          if (iso) {
            publishedAt = iso;
            break;
          }
        }

        const { excerpt, paragraphs, readMinutes, imageUrl } =
          extractItemContentAndImage(item, resolvedSiteUrl);
        const author = (item['dc:creator'] || item.creator || item.author || '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 80);
        const articleKey = makeArticleKey(link, title);

        articles.push({
          id: articleKey,
          articleKey,
          feedId,
          title,
          link,
          sourceName: resolvedTitle,
          sourceUrl: resolvedSiteUrl,
          faviconUrl: resolvedFavicon,
          category,
          author,
          publishedAt,
          excerpt,
          paragraphs,
          imageUrl,
          readMinutes,
        });
      }

      articles.sort((a, b) => {
        const tA = getArticleTimestamp(a.publishedAt);
        const tB = getArticleTimestamp(b.publishedAt);
        if (tB !== tA) return tB - tA;
        return a.articleKey.localeCompare(b.articleKey);
      });

      const entry: FeedCacheEntry = {
        fetchedAt: Date.now(),
        articles: articles.slice(0, 14),
        siteTitle: resolvedTitle,
        siteUrl: resolvedSiteUrl,
        faviconUrl: resolvedFavicon,
      };
      setBoundedCache(
        feedCache,
        cacheKey,
        entry,
        MAX_FEED_CACHE_ENTRIES,
        CACHE_TTL_MS
      );
      return entry;
    })().finally(() => {
      inFlightFeeds.delete(cacheKey);
    });

    inFlightFeeds.set(cacheKey, pending);
  }

  const baseEntry = await pending;
  return attachFeedMetadata(baseEntry, feedId, sourceName, category, faviconUrl);
}

async function discoverFeedFromUrl(inputUrl: string): Promise<{
  feedUrl: string;
  siteUrl: string;
  name: string;
  description: string;
  faviconUrl: string;
  sampleCount: number;
  sampleTitle: string;
}> {
  const { text, finalUrl, contentType } = await safeFetchText(
    inputUrl,
    'application/rss+xml, application/atom+xml, application/xml, text/html;q=0.9, */*;q=0.5'
  );

  // Case 1: The URL itself is already a valid RSS/Atom feed
  if (looksLikeFeedXml(text, contentType)) {
    try {
      const parsed = await rssParser.parseString(text);
      const origin = new URL(finalUrl).origin;
      const siteUrl = sanitizeHttpUrl(parsed.link) || origin;
      const name = (parsed.title || new URL(siteUrl).hostname)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 120);
      return {
        feedUrl: finalUrl,
        siteUrl,
        name,
        description: (parsed.description || '').replace(/\s+/g, ' ').trim().slice(0, 220),
        faviconUrl: buildFaviconUrl(siteUrl),
        sampleCount: parsed.items?.length || 0,
        sampleTitle: parsed.items?.[0]?.title?.trim().slice(0, 140) || '',
      };
    } catch {
      // Fall through to HTML discovery
    }
  }

  // Case 2: HTML page — inspect <link rel="alternate"> tags
  const $ = cheerio.load(text);
  const alternateCandidates: string[] = [];
  $(
    'link[rel~="alternate"][type*="rss"], link[rel~="alternate"][type*="atom"], link[rel~="alternate"][type*="xml"]'
  ).each((_, el) => {
    const href = $(el).attr('href');
    const resolved = sanitizeHttpUrl(href, finalUrl);
    if (resolved && !alternateCandidates.includes(resolved)) {
      alternateCandidates.push(resolved);
    }
  });

  const origin = new URL(finalUrl).origin;
  const pageTitle = $('title').first().text().replace(/\s+/g, ' ').trim().slice(0, 100);

  const tryCandidate = async (candidate: string) => {
    const res = await safeFetchText(
      candidate,
      'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9'
    );
    if (!looksLikeFeedXml(res.text, res.contentType)) {
      throw new Error('Not a feed');
    }
    const parsed = await rssParser.parseString(res.text);
    if (!parsed.items || parsed.items.length === 0) {
      throw new Error('Empty feed');
    }

    const siteUrl = sanitizeHttpUrl(parsed.link) || origin;
    const name = (parsed.title || pageTitle || new URL(siteUrl).hostname)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);

    return {
      feedUrl: res.finalUrl,
      siteUrl,
      name,
      description: (parsed.description || '').replace(/\s+/g, ' ').trim().slice(0, 220),
      faviconUrl: buildFaviconUrl(siteUrl),
      sampleCount: parsed.items.length,
      sampleTitle: parsed.items[0]?.title?.trim().slice(0, 140) || '',
    };
  };

  // Try declared <link rel="alternate"> candidates first in parallel
  if (alternateCandidates.length > 0) {
    try {
      return await Promise.any(alternateCandidates.slice(0, 4).map(tryCandidate));
    } catch {
      // Fall through to common RSS path probes
    }
  }

  // Probe common RSS paths in parallel as fallback
  const fallbackProbes = ['/feed/', '/feed', '/rss.xml', '/rss', '/atom.xml', '/feed.xml']
    .map((suffix) => `${origin}${suffix}`)
    .filter((probe) => !alternateCandidates.includes(probe));

  if (fallbackProbes.length > 0) {
    try {
      return await Promise.any(fallbackProbes.map(tryCandidate));
    } catch {
      // All probes failed
    }
  }

  throw new Error(
    'Nessun feed RSS o Atom trovato su questo sito. Prova a incollare direttamente l’indirizzo del feed (es. /feed o /rss.xml).'
  );
}

// --- Express App ---

const ALLOWED_CAPACITOR_ORIGINS = new Set([
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use('/api/rss', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_CAPACITOR_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Discover an RSS/Atom feed from any site URL or direct feed URL
  app.post('/api/rss/discover', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    if (!rawUrl.trim()) {
      res.status(400).json({ error: 'Inserisci un indirizzo web o un link RSS.' });
      return;
    }

    try {
      const discovered = await discoverFeedFromUrl(rawUrl);
      res.json(discovered);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Impossibile analizzare questo sito.';
      res.status(400).json({ error: message });
    }
  });

  // Batch-fetch articles from the user's enabled RSS feeds
  app.post('/api/rss/batch', async (req, res) => {
    const feedsInput = req.body?.feeds;
    const bypassCache = req.body?.forceRefresh === true;

    if (!Array.isArray(feedsInput)) {
      res.status(400).json({ error: 'Elenco feed non valido.' });
      return;
    }

    const boundedFeeds = feedsInput.slice(0, MAX_BATCH_FEEDS);
    const feedStatuses: Array<{
      feedId: string;
      ok: boolean;
      count: number;
      error?: string;
    }> = [];

    const results = await Promise.all(
      boundedFeeds.map(async (item) => {
        const feedId = typeof item?.id === 'string' ? item.id.slice(0, 128) : 'feed';
        const url = typeof item?.url === 'string' ? item.url.slice(0, 1000) : '';
        const name = typeof item?.name === 'string' ? item.name.slice(0, 120) : '';
        const siteUrl = typeof item?.siteUrl === 'string' ? item.siteUrl.slice(0, 1000) : '';
        const category =
          typeof item?.category === 'string' && item.category.trim()
            ? item.category.trim().slice(0, 40)
            : 'Generale';
        const faviconUrl =
          typeof item?.faviconUrl === 'string' ? item.faviconUrl.slice(0, 1000) : '';

        try {
          const parsed = await fetchAndParseFeed(
            feedId,
            url,
            name,
            siteUrl,
            category,
            faviconUrl,
            bypassCache
          );
          feedStatuses.push({ feedId, ok: true, count: parsed.articles.length });
          return parsed.articles;
        } catch (err) {
          feedStatuses.push({
            feedId,
            ok: false,
            count: 0,
            error: err instanceof Error ? err.message : 'Errore nel caricamento del feed.',
          });
          return [] as ParsedArticle[];
        }
      })
    );

    const seenKeys = new Set<string>();
    const merged: ParsedArticle[] = [];
    for (const batch of results) {
      for (const art of batch) {
        if (!seenKeys.has(art.articleKey)) {
          seenKeys.add(art.articleKey);
          merged.push(art);
        }
      }
    }

    merged.sort((a, b) => {
      const tA = getArticleTimestamp(a.publishedAt);
      const tB = getArticleTimestamp(b.publishedAt);
      if (tB !== tA) return tB - tA;
      return a.articleKey.localeCompare(b.articleKey);
    });

    res.json({
      articles: merged,
      feedStatuses,
      fetchedAt: new Date().toISOString(),
    });
  });

  // Safe OpenGraph image lookup for articles missing a thumbnail in XML
  app.get('/api/rss/og-image', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 1000) {
      res.status(400).json({ imageUrl: '' });
      return;
    }

    const cached = ogImageCache.get(rawUrl);
    if (cached && Date.now() - cached.fetchedAt < OG_CACHE_TTL_MS) {
      res.json({ imageUrl: cached.url });
      return;
    }

    try {
      const { text, finalUrl } = await safeFetchText(rawUrl, 'text/html,*/*;q=0.5');
      const $ = cheerio.load(text.slice(0, 120_000));
      const ogImg =
        $('meta[property="og:image"]').attr('content') ||
        $('meta[name="twitter:image"]').attr('content') ||
        '';
      const safeImg = sanitizeHttpUrl(ogImg, finalUrl);
      setBoundedCache(
        ogImageCache,
        rawUrl,
        { url: safeImg, fetchedAt: Date.now() },
        MAX_OG_CACHE_ENTRIES,
        OG_CACHE_TTL_MS
      );
      res.json({ imageUrl: safeImg });
    } catch {
      res.json({ imageUrl: '' });
    }
  });

  // Mount Vite in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sfoglia server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
