const AI_EDITORIAL_PROVENANCE_ENABLED = false; // Endpoint cannot yet verify provenance of submitted text.
import {canFetchEditorialFeed,canUseArticle,EDITORIAL_BLOCKED,referenceDiscovery,restrictArticle} from './src/lib/editorialRegistry.ts';
import {metProxy} from './src/lib/metProxy.ts';
import {normalizeLinkedText,type TextSegment} from './src/lib/readerLinks.ts';
import type {AnyNode} from 'domhandler';
import type {ArticleLink} from './src/types/feed.ts';
import {tryFeedSlash,InvalidRssEndpoint,canonicalFeedEndpoint} from './src/lib/feedUrl.ts';
import { RequestBackoff, RequestFailure, BackoffError, annotateRetry, retryAtForError } from './src/lib/requestBackoff.ts';
import { ResourceCache, SharedRequests } from './src/lib/resourceBudget.ts';
import { AMAZON_PRICE_SELECTORS, AMAZON_SPLIT_PRICE_SELECTORS, parseAmazonOfferPrice, parseAmazonSplitPrice } from './src/lib/amazonOfferPrice.ts';
import {collectCoverCandidates,jsonLdCoverValues} from './src/lib/coverRecovery.ts';
import express from 'express';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import Parser from 'rss-parser';
import type { HtmlDocument, HtmlSelection } from './src/lib/serverHtmlSelection.ts';
import type { Element } from 'domhandler';
import { loadHtmlSafe } from './src/lib/serverHtmlBudget.ts';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

// Audio TTS requires v1beta (SDK 3.0+ defaults to v1).
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const TTS_VOICE_STYLES: Record<string, string> = {
  Kore: 'Leggi in italiano con voce giornalistica chiara, naturale, calda ed equilibrata.',
  Zephyr: 'Leggi in italiano con voce narrativa morbida, luminosa e coinvolgente.',
  Charon: 'Leggi in italiano con voce profonda, calma e posata da documentario.',
  Puck: 'Leggi in italiano con voce vivace, brillante, espressiva e scorrevole.',
  Fenrir: 'Leggi in italiano con voce decisa, autorevole e molto nitida.',
};

const TTS_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_TTS_CACHE_ENTRIES = 25;
const MAX_TTS_TEXT_CHARS = 4500;
const TTS_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const TTS_RATE_LIMIT_MAX = 12;
const TTS_GLOBAL_MINUTE_MAX = 60;
const TTS_GLOBAL_DAILY_MAX = (() => {
  const raw = Number(process.env.TTS_GLOBAL_DAILY_LIMIT);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 1000;
})();
const ttsCache = new Map<string, { audioBase64: string; fetchedAt: number }>();
const ttsRateMap = new Map<string, { count: number; resetAt: number }>();
let ttsGlobalMinute = { count: 0, resetAt: 0 };
let ttsGlobalDay = { count: 0, resetAt: 0 };

function checkTtsRateLimit(clientKey: string): { ok: boolean; reason?: 'ip' | 'global' } {
  const now = Date.now();
  if (now >= ttsGlobalMinute.resetAt) {
    ttsGlobalMinute = { count: 0, resetAt: now + 60 * 1000 };
  }
  if (now >= ttsGlobalDay.resetAt) {
    ttsGlobalDay = { count: 0, resetAt: now + 24 * 60 * 60 * 1000 };
  }
  if (ttsGlobalMinute.count >= TTS_GLOBAL_MINUTE_MAX || ttsGlobalDay.count >= TTS_GLOBAL_DAILY_MAX) {
    return { ok: false, reason: 'global' };
  }

  const entry = ttsRateMap.get(clientKey);
  if (!entry || now >= entry.resetAt) {
    ttsRateMap.set(clientKey, { count: 1, resetAt: now + TTS_RATE_LIMIT_WINDOW_MS });
    if (ttsRateMap.size > 500) {
      for (const [k, v] of ttsRateMap.entries()) {
        if (now >= v.resetAt) ttsRateMap.delete(k);
      }
      while (ttsRateMap.size > 1000) {
        const oldest = ttsRateMap.keys().next().value;
        if (oldest === undefined) break;
        ttsRateMap.delete(oldest);
      }
    }
    ttsGlobalMinute.count += 1;
    ttsGlobalDay.count += 1;
    return { ok: true };
  }
  if (entry.count >= TTS_RATE_LIMIT_MAX) {
    return { ok: false, reason: 'ip' };
  }
  entry.count += 1;
  ttsGlobalMinute.count += 1;
  ttsGlobalDay.count += 1;
  return { ok: true };
}

const PORT = 3000;

// Bounded parsing of untrusted external HTML.
// Limite di richieste per le rotte che scaricano pagine esterne
const fetchHits = new Map<string, number>();
let fetchWindowStart = Date.now();

function allowFetchRequest(clientKey: string): boolean {
  if (Date.now() - fetchWindowStart >= 60_000) {
    fetchHits.clear();
    fetchWindowStart = Date.now();
  }
  const total = (fetchHits.get('*') ?? 0) + 1;
  const mine = (fetchHits.get(clientKey) ?? 0) + 1;
  if (mine > 240 || total > 1500) return false;
  fetchHits.set('*', total);
  fetchHits.set(clientKey, mine);
  return true;
}
const FETCH_TIMEOUT_MS = 8000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_REDIRECTS = 3;
const CACHE_TTL_MS = 3 * 60 * 1000; // 3 minutes
const OG_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const ARTICLE_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const TELEGRAM_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const MAX_FEED_CACHE_ENTRIES = 150;
const MAX_OG_CACHE_ENTRIES = 300;
const MAX_ARTICLE_CACHE_ENTRIES = 100;
const MAX_TELEGRAM_CACHE_ENTRIES = 60;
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
  fromCache?: boolean;
  articles: ParsedArticle[];
  siteTitle: string;
  siteUrl: string;
  faviconUrl: string;
}

interface ServerArticleBlock {
  type: 'heading' | 'paragraph' | 'quote' | 'list' | 'image';
  text?: string;
  links?: ArticleLink[];
  itemLinks?:ArticleLink[][];
  items?: string[];
  src?: string;
  alt?: string;
  caption?: string;
}

interface ServerFullArticle {
  url: string;
  title?: string;
  author?: string;
  leadImageUrl?: string;
  blocks: ServerArticleBlock[];
  wordCount: number;
  readMinutes: number;
  source: 'full' | 'rss';
}

const feedCache = new Map<string, FeedCacheEntry>();
const inFlightFeeds = new Map<string, Promise<FeedCacheEntry>>();
const sourceRequests = new SharedRequests<{text:string;finalUrl:string;contentType:string}>(4,false);
const sourceBackoff = new RequestBackoff();
const feedParseBackoff = new RequestBackoff();
const ogImageCache = new ResourceCache<{urls:string[];fetchedAt:number}>(MAX_OG_CACHE_ENTRIES,512*1024);
const ogImageRequests = new SharedRequests<string[]>(2,false);
const articleCache = new Map<string, { data: ServerFullArticle; fetchedAt: number }>();

interface ServerTelegramChannelResult {
  username: string;
  title: string;
  description: string;
  avatarUrl: string;
  channelUrl: string;
  articles: ParsedArticle[];
  fetchedAt: number;
}
const telegramCache = new Map<string, ServerTelegramChannelResult>();
const telegramRequests = new SharedRequests<ServerTelegramChannelResult>(3,false);

const TELEGRAM_USERNAME_RE = /^[A-Za-z][A-Za-z0-9_]{3,31}$/;
const TELEGRAM_FOLDER_CODE_RE = /^[A-Za-z0-9_-]{4,80}$/;
const RESERVED_TELEGRAM_HANDLES = new Set([
  'addlist',
  'addstickers',
  'addemoji',
  'addtheme',
  'joinchat',
  'share',
  'proxy',
  'socks',
  'login',
  'iv',
  's',
  'c',
  'botfather',
  'telegram',
  'spambot',
  'premiumbot',
  'wallet',
  'setlanguage',
  'confirmphone',
  'bg',
  'boost',
  'giftcode',
  'invoice',
  'nft',
  'web',
  'contact',
  'support',
  'dl',
  'faq',
  'privacy',
  'tos',
  'apps',
  'blog',
  'press',
  'jobs',
  'stickers',
  'emoji',
  'themes',
  'stars',
  'premium',
  'contest',
  'translations',
  'instantview',
  'donate',
  'verify',
]);

function normalizeTelegramFolderUrlServer(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300) return null;
  const withProto = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^(www\.)?(t\.me|telegram\.me|telegram\.dog)\//i.test(trimmed)
      ? `https://${trimmed}`
      : null;
  if (!withProto) return null;
  try {
    const parsed = new URL(withProto);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (host !== 't.me' && host !== 'telegram.me' && host !== 'telegram.dog') {
      return null;
    }
    const segments = parsed.pathname.split('/').map((s) => s.trim()).filter(Boolean);
    if (segments.length < 2 || segments[0].toLowerCase() !== 'addlist') {
      return null;
    }
    const code = segments[1].split(/[?#]/)[0].trim();
    if (!TELEGRAM_FOLDER_CODE_RE.test(code)) return null;
    return `https://t.me/addlist/${code}`;
  } catch {
    return null;
  }
}

function normalizeTelegramUsernameServer(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 200) return null;
  let candidate = trimmed;

  if (/^(https?:\/\/)?(www\.)?(t\.me|telegram\.me|telegram\.dog)\//i.test(candidate)) {
    const withProto = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
    try {
      const parsed = new URL(withProto);
      const segments = parsed.pathname.split('/').map((s) => s.trim()).filter(Boolean);
      if (segments.length === 0) return null;
      if (segments[0].toLowerCase() === 's' && segments[1]) {
        candidate = segments[1];
      } else {
        candidate = segments[0];
      }
    } catch {
      return null;
    }
  }

  candidate = candidate.replace(/^@+/, '').split(/[?#]/)[0].trim();
  if (!TELEGRAM_USERNAME_RE.test(candidate)) return null;
  return candidate.toLowerCase();
}

function extractCssBgUrl(styleAttr: string | undefined): string {
  if (!styleAttr) return '';
  const match = styleAttr.match(/background-image\s*:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/i);
  if (!match?.[1]) return '';
  return sanitizeHttpUrl(match[1].trim());
}

export function parseTelegramChannelHtmlServer(
  html: string,
  username: string,
  fallbackCategory: string
): ServerTelegramChannelResult {
  const $ = loadHtmlSafe(html);
  const channelUrl = `https://t.me/${username}`;

  const rawTitle = $('.tgme_channel_info_header_title').first().text().replace(/\s+/g, ' ').trim();
  const title = (rawTitle || `@${username}`).slice(0, 120);
  const description = $('.tgme_channel_info_description').first().text().replace(/\s+/g, ' ').trim().slice(0, 300);
  const avatarSrc = $('.tgme_page_photo_image img').first().attr('src');
  const avatarUrl = sanitizeHttpUrl(avatarSrc);

  const hasHistory = $('.tgme_channel_history, .tgme_widget_message_wrap').length > 0;
  if (!rawTitle && !hasHistory) {
    throw new Error(
      'Canale Telegram non trovato oppure privato. Sono supportati solo i canali pubblici con anteprima web.'
    );
  }

  const articles: ParsedArticle[] = [];
  const feedId = `tg_${username}`;

  $('.tgme_widget_message_wrap').each((_idx, wrapEl) => {
    const msgEl = $(wrapEl).find('.tgme_widget_message').first();
    if (!msgEl.length) return;
    if (msgEl.hasClass('service_message')) return;

    const dataPost = (msgEl.attr('data-post') || '').trim();
    const postMatch = dataPost.match(/^([A-Za-z0-9_]+)\/(\d+)$/);
    const postId = postMatch ? postMatch[2] : '';
    const postLink = postId ? `https://t.me/${username}/${postId}` : channelUrl;

    const textEl = msgEl.find('.tgme_widget_message_text').first().clone();
    textEl.find('br').replaceWith('\n');
    const rawText = textEl.text().replace(/\r/g, '').trim();

    const previewTitle = msgEl
      .find('.tgme_widget_message_link_preview .link_preview_title')
      .first()
      .text()
      .replace(/\s+/g, ' ')
      .trim();
    const previewDesc = msgEl
      .find('.tgme_widget_message_link_preview .link_preview_description')
      .first()
      .text()
      .replace(/\s+/g, ' ')
      .trim();

    const combinedText = [rawText, !rawText ? previewTitle : '', !rawText ? previewDesc : '']
      .filter(Boolean)
      .join('\n\n')
      .trim();

    const photoUrl =
      extractCssBgUrl(msgEl.find('.tgme_widget_message_photo_wrap').first().attr('style')) ||
      extractCssBgUrl(msgEl.find('.tgme_widget_message_video_thumb').first().attr('style')) ||
      extractCssBgUrl(msgEl.find('.link_preview_image').first().attr('style')) ||
      extractCssBgUrl(msgEl.find('.link_preview_right_image').first().attr('style'));

    if (!combinedText && !photoUrl) return;

    const paragraphs = combinedText
      .split(/\n{1,}/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 16);

    const firstLine = previewTitle || paragraphs[0] || `Post da ${title}`;
    const postTitle =
      firstLine.length > 150 ? `${firstLine.slice(0, 147).trimEnd()}…` : firstLine;
    const excerptSource = paragraphs.join(' ').trim();
    const excerpt =
      excerptSource.length > 240
        ? `${excerptSource.slice(0, 237).trimEnd()}…`
        : excerptSource;

    const datetimeAttr = msgEl.find('.tgme_widget_message_date time[datetime]').first().attr('datetime') || '';
    const parsedDate = datetimeAttr ? new Date(datetimeAttr) : null;
    const publishedAt =
      parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : '';

    const wordCount = excerptSource.split(/\s+/).filter(Boolean).length;
    const readMinutes = Math.max(1, Math.round(wordCount / 180));
    const articleKey = `tg_${username}_${postId || crypto.createHash('sha1').update(postTitle + publishedAt).digest('hex').slice(0, 12)}`;

    articles.push({
      id: articleKey,
      articleKey,
      feedId,
      title: postTitle,
      link: postLink,
      sourceName: title,
      sourceUrl: channelUrl,
      faviconUrl: avatarUrl,
      category: (fallbackCategory || 'Telegram').trim().slice(0, 40) || 'Telegram',
      author: `@${username}`,
      publishedAt,
      excerpt,
      paragraphs,
      imageUrl: photoUrl,
      readMinutes,
    });
  });

  // Sort newest first and keep latest 30 posts
  articles.sort((a, b) => {
    const tA = getArticleTimestamp(a.publishedAt);
    const tB = getArticleTimestamp(b.publishedAt);
    if (tB !== tA) return tB - tA;
    return b.articleKey.localeCompare(a.articleKey);
  });

  return {
    username,
    title,
    description,
    avatarUrl,
    channelUrl,
    articles: articles.slice(0, 30),
    fetchedAt: Date.now(),
  };
}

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

interface ValidatedExternalTarget {
  url: URL;
  pinnedAddress: string;
  pinnedFamily: number;
}

async function validateExternalUrl(rawUrl: string): Promise<ValidatedExternalTarget> {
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

  const strippedHost =
    parsed.hostname.startsWith('[') && parsed.hostname.endsWith(']')
      ? parsed.hostname.slice(1, -1)
      : parsed.hostname;
  const literalFamily = net.isIP(strippedHost);
  if (literalFamily === 4 || literalFamily === 6) {
    if (isBlockedIp(strippedHost)) {
      throw new Error('Indirizzo di rete privato o non pubblico bloccato.');
    }
    return { url: parsed, pinnedAddress: strippedHost, pinnedFamily: literalFamily };
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(strippedHost, { all: true });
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

  return {
    url: parsed,
    pinnedAddress: records[0].address,
    pinnedFamily: records[0].family === 6 ? 6 : 4,
  };
}

interface PinnedHttpResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

function pinnedHttpGet(
  target: ValidatedExternalTarget,
  headers: Record<string, string>,
  timeoutMs: number,
  maxBytes: number,
  options?: { allowOversizedPartial?: boolean; rejectNon2xx?: boolean }
): Promise<PinnedHttpResponse> {
  return new Promise((resolve, reject) => {
    const { url, pinnedAddress, pinnedFamily } = target;
    const isHttps = url.protocol === 'https:';
    const rawHost =
      url.hostname.startsWith('[') && url.hostname.endsWith(']')
        ? url.hostname.slice(1, -1)
        : url.hostname;
    const port = url.port ? Number(url.port) : isHttps ? 443 : 80;
    const transport = isHttps ? https : http;

    let settled = false;
    const settleResolve = (val: PinnedHttpResponse) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const settleReject = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };

    const pinnedLookup: net.LookupFunction = (_host, lookupOpts, cb) => {
      if (isBlockedIp(pinnedAddress)) {
        cb(new Error('Indirizzo di rete privato o non pubblico bloccato.'), '', 4);
        return;
      }
      if (typeof lookupOpts === 'object' && lookupOpts !== null && lookupOpts.all) {
        cb(null, [{ address: pinnedAddress, family: pinnedFamily }]);
        return;
      }
      cb(null, pinnedAddress, pinnedFamily);
    };

    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: rawHost,
        port,
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        headers: {
          Host: url.host,
          'Accept-Encoding': 'gzip, deflate, br',
          ...headers,
        },
        lookup: pinnedLookup,
        ...(isHttps && !net.isIP(rawHost) ? { servername: rawHost } : {}),
      },
      (res) => {
        const status = res.statusCode ?? 0;

        // Redirects: return headers immediately without buffering body
        if (status >= 300 && status < 400) {
          res.resume();
          settleResolve({ status, headers: res.headers, body: '' });
          return;
        }

        if (options?.rejectNon2xx && (status < 200 || status >= 300)) {
          res.resume();
          settleResolve({ status, headers: res.headers, body: '' });
          return;
        }

        const rawContentLength = res.headers['content-length'];
        const contentLength = Array.isArray(rawContentLength)
          ? Number(rawContentLength[0])
          : Number(rawContentLength);
        if (
          !options?.allowOversizedPartial &&
          Number.isFinite(contentLength) &&
          contentLength > maxBytes
        ) {
          res.destroy();
          req.destroy();
          settleReject(new Error('Il contenuto del feed supera il limite consentito.'));
          return;
        }

        const encodingHeader = String(res.headers['content-encoding'] || '')
          .toLowerCase()
          .trim();
        let stream: NodeJS.ReadableStream = res;
        if (encodingHeader === 'gzip' || encodingHeader === 'x-gzip') {
          stream = res.pipe(zlib.createGunzip());
        } else if (encodingHeader === 'deflate') {
          stream = res.pipe(zlib.createInflate());
        } else if (encodingHeader === 'br') {
          stream = res.pipe(zlib.createBrotliDecompress());
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;

        stream.on('data', (chunk: Buffer | string) => {
          if (settled) return;
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buf.byteLength;
          if (totalBytes > maxBytes) {
            if (options?.allowOversizedPartial) {
              const keep = Math.max(0, maxBytes - (totalBytes - buf.byteLength));
              if (keep > 0) chunks.push(buf.subarray(0, keep));
              res.destroy();
              req.destroy();
              settleResolve({
                status,
                headers: res.headers,
                body: Buffer.concat(chunks).toString('utf-8'),
              });
              return;
            }
            res.destroy();
            req.destroy();
            settleReject(new Error('Il contenuto del feed supera il limite consentito.'));
            return;
          }
          chunks.push(buf);
        });

        stream.on('end', () => {
          settleResolve({
            status,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf-8'),
          });
        });

        stream.on('error', () => {
          settleReject(new Error('Errore durante la lettura della risposta del sito.'));
        });
        res.on('error', () => {
          settleReject(new Error('Impossibile contattare il sito richiesto.'));
        });
      }
    );

    const timer = setTimeout(() => {
      const timeoutErr = new Error('Timeout durante il caricamento del sito.');
      timeoutErr.name = 'AbortError';
      req.destroy(timeoutErr);
      settleReject(timeoutErr);
    }, timeoutMs);

    req.on('error', (err) => {
      if (err instanceof Error && err.name === 'AbortError') {
        settleReject(new Error('Timeout durante il caricamento del sito.'));
        return;
      }
      if (err instanceof Error && err.message.includes('non pubblico')) {
        settleReject(err);
        return;
      }
      settleReject(new Error('Impossibile contattare il sito richiesto.'));
    });

    req.end();
  });
}

async function safeFetchText(
  initialUrl: string,
  acceptHeader: string
): Promise<{ text: string; finalUrl: string; contentType: string }> {
  let target = await validateExternalUrl(initialUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await pinnedHttpGet(
      target,
      {
        'User-Agent': USER_AGENT,
        Accept: acceptHeader,
        'Accept-Language': 'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7',
      },
      FETCH_TIMEOUT_MS,
      MAX_RESPONSE_BYTES,
      { rejectNon2xx: true }
    );

    if (response.status >= 300 && response.status < 400) {
      const rawLocation = response.headers.location;
      const location = Array.isArray(rawLocation) ? rawLocation[0] : rawLocation;
      if (!location || hop === MAX_REDIRECTS) {
        throw new Error('Troppi reindirizzamenti dal sito.');
      }
      const resolvedNext = new URL(location, target.url.toString()).toString();
      target = await validateExternalUrl(resolvedNext);
      continue;
    }

    if (response.status < 200 || response.status >= 300) {
      const rawRetry=response.headers['retry-after'];
      throw new RequestFailure(`Il sito ha risposto con stato HTTP ${response.status}.`,response.status,Array.isArray(rawRetry)?rawRetry[0]:rawRetry);
    }

    const rawCt = response.headers['content-type'];
    return {
      text: response.body,
      finalUrl: target.url.toString(),
      contentType: Array.isArray(rawCt) ? rawCt[0] || '' : rawCt || '',
    };
  }

  throw new Error('Impossibile completare la richiesta.');
}

/** Shared, bounded upstream requests for RSS/YouTube and Telegram only.
 * One cooldown per resource; manual refresh cannot bypass Retry-After. */
function fetchSourceText(url: string, accept: string) {
  const key=JSON.stringify([url.trim(),accept]);
  return sourceRequests.run(key,async()=>{
    sourceBackoff.assertReady(key);
    try {
      const result=await safeFetchText(url,accept);
      sourceBackoff.success(key);
      return result;
    } catch(error) {
      throw annotateRetry(error,sourceBackoff.failure(key,error));
    }
  });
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

function isPlaceholderOrTrackingImage(url: string): boolean {
  if (!url) return true;
  const lower = url.toLowerCase();
  if (lower.startsWith('data:') || lower.startsWith('blob:')) return true;
  return (
    lower.includes('pixel') ||
    lower.includes('tracker') ||
    lower.includes('spacer') ||
    lower.includes('1x1') ||
    lower.includes('blank.gif') ||
    lower.includes('transparent.png') ||
    lower.includes('gravatar.com/avatar') ||
    lower.includes('feeds.feedburner.com/~r/') ||
    lower.endsWith('.svg') ||
    lower.includes('.svg?')
  );
}

function pickBestServerSrcset(srcset: string | undefined, baseUrl: string): string {
  if (!srcset) return '';
  const candidates: Array<{ url: string; score: number }> = [];
  for (const part of srcset.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const tokens = trimmed.split(/\s+/);
    const safe = sanitizeHttpUrl(tokens[0], baseUrl);
    if (!safe || isPlaceholderOrTrackingImage(safe)) continue;
    const descriptor = tokens[1] || '';
    const wMatch = descriptor.match(/^(\d+)w$/i);
    const xMatch = descriptor.match(/^(\d+(?:\.\d+)?)x$/i);
    const score = wMatch
      ? Number.parseInt(wMatch[1], 10)
      : xMatch
        ? Number.parseFloat(xMatch[1]) * 1000
        : 0;
    candidates.push({ url: safe, score });
  }
  if (candidates.length === 0) return '';
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].url;
}

function extractImageFromItem(
  item: Parser.Item & CustomRssItem,
  baseUrl: string,
  parsedHtmlDocs: HtmlDocument[]
): string {
  // 1. media:content
  const mediaContent = item['media:content'];
  if (Array.isArray(mediaContent)) {
    for (const entry of mediaContent) {
      const candidate = sanitizeHttpUrl(entry?.$?.url, baseUrl);
      if (
        candidate &&
        !isPlaceholderOrTrackingImage(candidate) &&
        (!entry?.$?.medium || entry.$.medium === 'image')
      ) {
        return candidate;
      }
    }
  } else if (mediaContent?.$?.url) {
    const candidate = sanitizeHttpUrl(mediaContent.$.url, baseUrl);
    if (candidate && !isPlaceholderOrTrackingImage(candidate)) return candidate;
  }

  // 2. media:thumbnail
  const mediaThumb = item['media:thumbnail'];
  if (Array.isArray(mediaThumb)) {
    for (const entry of mediaThumb) {
      const candidate = sanitizeHttpUrl(entry?.$?.url, baseUrl);
      if (candidate && !isPlaceholderOrTrackingImage(candidate)) return candidate;
    }
  } else if (mediaThumb?.$?.url) {
    const candidate = sanitizeHttpUrl(mediaThumb.$.url, baseUrl);
    if (candidate && !isPlaceholderOrTrackingImage(candidate)) return candidate;
  }

  // 3. enclosure
  if (item.enclosure?.url) {
    const type = item.enclosure.type || '';
    if (
      !type ||
      type.startsWith('image/') ||
      /\.(jpe?g|png|webp|avif|gif)(\?|$)/i.test(item.enclosure.url)
    ) {
      const candidate = sanitizeHttpUrl(item.enclosure.url, baseUrl);
      if (candidate && !isPlaceholderOrTrackingImage(candidate)) return candidate;
    }
  }

  // 4. itunes:image
  if (item.itunes?.image) {
    const candidate = sanitizeHttpUrl(item.itunes.image, baseUrl);
    if (candidate && !isPlaceholderOrTrackingImage(candidate)) return candidate;
  }

  // 5. First meaningful image across ALL HTML snippets
  for (const parsedHtml of parsedHtmlDocs) {
    for (const sourceEl of parsedHtml('picture source').toArray()) {
      const fromSet =
        pickBestServerSrcset(parsedHtml(sourceEl).attr('data-srcset'), baseUrl) ||
        pickBestServerSrcset(parsedHtml(sourceEl).attr('srcset'), baseUrl);
      if (fromSet) return fromSet;
    }

    for (const imgEl of parsedHtml('img').toArray()) {
      const widthAttr = Number(parsedHtml(imgEl).attr('width') || 0);
      const heightAttr = Number(parsedHtml(imgEl).attr('height') || 0);
      if ((widthAttr > 0 && widthAttr < 60) || (heightAttr > 0 && heightAttr < 60)) {
        continue;
      }
      const attrCandidates = [
        parsedHtml(imgEl).attr('data-src'),
        parsedHtml(imgEl).attr('data-lazy-src'),
        parsedHtml(imgEl).attr('data-original'),
        parsedHtml(imgEl).attr('data-hi-res-src'),
        parsedHtml(imgEl).attr('data-url'),
        parsedHtml(imgEl).attr('data-original-src'),
        pickBestServerSrcset(parsedHtml(imgEl).attr('data-srcset') || parsedHtml(imgEl).attr('data-lazy-srcset') || parsedHtml(imgEl).attr('srcset'), baseUrl),
        parsedHtml(imgEl).attr('src'),
      ];
      for (const raw of attrCandidates) {
        const candidate = sanitizeHttpUrl(raw, baseUrl);
        if (candidate && !isPlaceholderOrTrackingImage(candidate)) {
          return candidate;
        }
      }
      const fromSet =
        pickBestServerSrcset(parsedHtml(imgEl).attr('data-srcset'), baseUrl) ||
        pickBestServerSrcset(parsedHtml(imgEl).attr('data-lazy-srcset'), baseUrl) ||
        pickBestServerSrcset(parsedHtml(imgEl).attr('srcset'), baseUrl);
      if (fromSet) return fromSet;
    }
  }

  return '';
}

export function extractItemContentAndImage(
  item: Parser.Item & CustomRssItem,
  baseUrl: string
): { excerpt: string; paragraphs: string[]; readMinutes: number; imageUrl: string } {
  const htmlSnippets = [
    item['content:encoded'],
    item.content,
    item.summary,
  ].filter((s): s is string => typeof s === 'string' && s.trim().length > 0);
  const parsedHtmlDocs = htmlSnippets.map((snippet) => loadHtmlSafe(snippet));
  const $ = parsedHtmlDocs[0] ?? null;

  // Extract image before stripping elements from DOM
  const imageUrl = extractImageFromItem(item, baseUrl, parsedHtmlDocs);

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

  const trimmedParagraphs = paragraphs.slice(0, 40);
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

const NEGATIVE_NODE_PATTERN =
  /\b(cookie|consent|gdpr|newsletter|subscribe|related|correlat|recommended|most-read|mostread|read-also|readalso|recommendation|newsroom|relatednews|correlati|correlate|suggested|suggestion|trending|share|social|comment|sidebar|banner|promo|sponsor|advert|ad-slot|ad-box|ad-container|ads-|paywall|breadcrumb|menu|nav|popup|modal|widget|outbrain|taboola|footer|author-bio|tag-list|tags)\b/i;

const BOILERPLATE_HEADING_PATTERN =
  /^(leggi anche|articoli correlati|potrebbe interessarti|commenti|condividi|iscriviti|newsletter|pubblicit[àa]|related|read more|comments|share|tags|argomenti)$/i;

const BOILERPLATE_TEXT_PATTERN =
  /^(leggi anche\s*:|riproduzione riservata|©|tutti i diritti riservati|condividi su|iscriviti alla newsletter|accetta i cookie)/i;

function extractJsonLdArticleMeta(
  $: HtmlDocument
): { articleBody: string; author: string; image: string; title: string } {
  let articleBody = '';
  let author = '';
  let image = '';
  let title = '';

  const inspectNode = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) inspectNode(item);
      return;
    }
    const rec = node as Record<string, unknown>;
    if (Array.isArray(rec['@graph'])) {
      inspectNode(rec['@graph']);
    }
    const rawType = rec['@type'];
    const types = Array.isArray(rawType)
      ? rawType.map((t) => String(t).toLowerCase())
      : typeof rawType === 'string'
        ? [rawType.toLowerCase()]
        : [];
    const isArticleLike = types.some(
      (t) => t.includes('article') || t.includes('blogposting') || t.includes('report')
    );

    if (isArticleLike || typeof rec.articleBody === 'string') {
      if (typeof rec.articleBody === 'string' && rec.articleBody.trim().length > articleBody.length) {
        articleBody = rec.articleBody.trim();
      }
      if (!title && typeof rec.headline === 'string') {
        title = rec.headline.replace(/\s+/g, ' ').trim().slice(0, 300);
      }
      if (!author && rec.author) {
        const a = Array.isArray(rec.author) ? rec.author[0] : rec.author;
        if (typeof a === 'string') {
          author = a.trim().slice(0, 80);
        } else if (a && typeof a === 'object' && typeof (a as Record<string, unknown>).name === 'string') {
          author = String((a as Record<string, unknown>).name).trim().slice(0, 80);
        }
      }
      if (!image && rec.image) {
        const img = Array.isArray(rec.image) ? rec.image[0] : rec.image;
        if (typeof img === 'string') {
          image = img;
        } else if (img && typeof img === 'object' && typeof (img as Record<string, unknown>).url === 'string') {
          image = String((img as Record<string, unknown>).url);
        }
      }
    }
  };

  $('script[type="application/ld+json"]').each((_, el) => {
    const raw = $(el).contents().text().trim();
    if (!raw || raw.length > 200_000) return;
    try {
      inspectNode(JSON.parse(raw));
    } catch {
      // Ignore malformed JSON-LD
    }
  });

  return { articleBody, author, image, title };
}

function isUsefulArticleImage(url: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (
    lower.includes('pixel') ||
    lower.includes('tracker') ||
    lower.includes('spacer') ||
    lower.includes('1x1') ||
    lower.includes('gravatar.com/avatar') ||
    lower.includes('feeds.feedburner.com/~r/') ||
    lower.endsWith('.svg') ||
    lower.includes('.svg?')
  ) {
    return false;
  }
  return true;
}

export function extractFullArticleFromHtml(html: string, finalUrl: string): ServerFullArticle {
  const $ = loadHtmlSafe(html);

  const jsonLd = extractJsonLdArticleMeta($);
  const metaTitle =
    $('meta[property="og:title"]').attr('content') ||
    $('h1').first().text() ||
    jsonLd.title ||
    '';
  const metaAuthor =
    $('meta[name="author"]').attr('content') ||
    $('meta[property="article:author"]').attr('content') ||
    jsonLd.author ||
    '';
  const rawLeadImg =
    $('meta[property="og:image"]').attr('content') ||
    $('meta[name="twitter:image"]').attr('content') ||
    jsonLd.image ||
    '';
  const leadImageUrl = sanitizeHttpUrl(rawLeadImg, finalUrl);

  // Strip non-content elements
  $(
    'script, style, noscript, iframe, svg, canvas, form, button, input, select, textarea, nav, header, footer, aside, dialog, template, [role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"], [aria-hidden="true"]'
  ).remove();

  // Strip obvious ad / cookie / related-articles / share blocks without deleting main/article/body
  $('div, section, ul, ol').each((_, el) => {
    const tagName = (el.tagName || '').toLowerCase();
    if (tagName === 'body' || tagName === 'main' || tagName === 'article') return;
    const node = $(el);
    if (node.find('article').length > 0) return;
    const ident = `${node.attr('class') || ''} ${node.attr('id') || ''}`.replace(/([a-z])([A-Z])/g,'$1-$2').replace(/_/g,'-');
    if (ident.trim() && NEGATIVE_NODE_PATTERN.test(ident)) {
      const pTextLen = node
        .find('p')
        .toArray()
        .reduce((acc, p) => acc + $(p).text().trim().length, 0);
      // Only remove if it doesn't accidentally wrap the whole article body
      if (pTextLen < 1200) {
        node.remove();
      }
    }
  });

  // Find the highest-scoring article body container
  const preferredSelectors = [
    '[itemprop="articleBody"]',
    'article',
    '.entry-content',
    '.post-content',
    '.article-body',
    '.article-content',
    '.story-body',
    '.content-body',
    '.article-text', '.article__body', '.news-text', '.news-txt', '.story-content', '.entry-body',
    'main',
  ];

  const candidateSet = new Set<Element>();
  for (const sel of preferredSelectors) {
    $(sel).each((_, el) => {
      candidateSet.add(el);
    });
  }
  $('div, section').each((_, el) => {
    const directP = $(el).children('p');
    if (directP.length >= 2) {
      candidateSet.add(el);
    }
  });

  const scoreElement = (el: Element): number => {
    const node = $(el);
    let pTextLen = 0;
    let pCount = 0;
    let linkTextLen = 0;

    node.find('p').each((_, p) => {
      const txt = $(p).text().replace(/\s+/g, ' ').trim();
      if (txt.length >= 30) {
        pTextLen += txt.length;
        pCount += 1;
      }
    });
    if (pTextLen < 120) return 0;

    node.find('a').each((_, a) => {
      linkTextLen += $(a).text().replace(/\s+/g, ' ').trim().length;
    });

    const totalTextLen = Math.max(1, node.text().replace(/\s+/g, ' ').trim().length);
    const linkDensity = Math.min(0.95, linkTextLen / totalTextLen);
    let score = pTextLen * (1 - linkDensity * 0.85) + pCount * 40;

    const tag = (el.tagName || '').toLowerCase();
    if (tag === 'article') score *= 1.15;
    if (node.attr('itemprop') === 'articleBody'||/\b(entry-content|post-content|article-body|article-content|article-text|article__body|news-text|news-txt|story-body|story-content|entry-body|content-body)\b/i.test(node.attr('class')||'')) score *= 2.2;
    if(tag==='main'&&node.find('article').length>0)score*=0.60;
    return score;
  };

  let bestEl: Element | null = null;
  let bestScore = 0;
  for (const el of candidateSet) {
    const sc = scoreElement(el);
    if (sc > bestScore) {
      bestScore = sc;
      bestEl = el;
    }
  }

  const root = bestEl ? $(bestEl) : $('body');
  const blocks: ServerArticleBlock[] = [];
  const seenTexts = new Set<string>();
  const seenImages = new Set<string>();


  const normalizedTitle = metaTitle.replace(/\s+/g, ' ').trim().toLowerCase();

  const linkedText=(node:AnyNode,limit:number)=>{
    const segments:TextSegment[]=[];
    const visit=(n:AnyNode,href?:string)=>{
      if(n.type==='text'){segments.push({text:n.data,href});return;}
      if('name' in n&&(n.name==='script'||n.name==='style'))return;
      const next='name' in n&&n.name==='a'&&'attribs' in n?sanitizeHttpUrl(n.attribs.href,finalUrl)||undefined:href;
      if('children' in n)for(const child of n.children)visit(child,next);
    };
    visit(node);return normalizeLinkedText(segments,limit);
  };
  const walk = (container: HtmlSelection<Element>) => {
    container.children().each((_, child) => {
      if (blocks.length >= 160) return;
      const tag = (child.tagName || '').toLowerCase();
      if (!tag) return;
      const el = $(child);
      const ident=`${el.attr('class')||''} ${el.attr('id')||''}`.replace(/([a-z])([A-Z])/g,'$1-$2').replace(/_/g,'-');
      if(['div','section','article','span','figure','ul','ol'].includes(tag)){
        const prose=el.find('p').toArray().reduce((n,p)=>n+$(p).text().trim().length,0);
        const linkedCard=el.find('a[href] img').length>0&&el.find('h2,h3,h4').length>0&&prose<120;
        if((NEGATIVE_NODE_PATTERN.test(ident)&&prose<1200)||linkedCard)return;
      }

      if (tag === 'h2' || tag === 'h3' || tag === 'h4') {
        const text = el.text().replace(/\s+/g, ' ').trim();
        if (
          text.length >= 4 &&
          text.length <= 240 &&
          !BOILERPLATE_HEADING_PATTERN.test(text) &&
          text.toLowerCase() !== normalizedTitle &&
          !seenTexts.has(text)
        ) {
          seenTexts.add(text);
          blocks.push({ type: 'heading', ...linkedText(child,240) });
        }
        return;
      }

      if (tag === 'blockquote') {
        const text = el.text().replace(/\s+/g, ' ').trim();
        if (text.length >= 20 && !seenTexts.has(text)) {
          seenTexts.add(text);
          blocks.push({ type: 'quote', ...linkedText(child,1200) });
        }
        return;
      }

      if (tag === 'ul' || tag === 'ol') {
        const items:string[]=[];const itemLinks:ArticleLink[][]=[];
        el.children('li').each((__,li)=>{
          if(items.length>=20)return;
          const item=linkedText(li,600);
          if(item.text.length>=18||item.links.length){items.push(item.text);itemLinks.push(item.links);}
        });
        if(items.length)blocks.push({type:'list',items,itemLinks});
        return;
      }

      if (tag === 'figure' || tag === 'picture' || tag === 'img') {
        const images=tag==='img'?el:el.find('img');
        images.each((_i,node)=>{
          const imgEl=$(node);
          const rawSrc =
            imgEl.attr('src') ||
            imgEl.attr('data-src') ||
            imgEl.attr('data-lazy-src') ||
            imgEl.attr('data-original') ||
            '';
          const widthAttr = Number(imgEl.attr('width') || 0);
          const heightAttr = Number(imgEl.attr('height') || 0);
          if ((widthAttr > 0 && widthAttr < 120) || (heightAttr > 0 && heightAttr < 80)) {
            return;
          }
          const safeSrc = sanitizeHttpUrl(rawSrc, finalUrl);
          if (safeSrc && isUsefulArticleImage(safeSrc) && !seenImages.has(safeSrc)) {
            seenImages.add(safeSrc);
            const alt = (imgEl.attr('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 200);
            const caption =
              tag === 'figure'
                ? el.find('figcaption').first().text().replace(/\s+/g, ' ').trim().slice(0, 260)
                : '';
            blocks.push({
              type: 'image',
              src: safeSrc,
              alt,
              caption: caption || undefined,
            });
          }
        });
        return;
      }

      if (tag === 'p' || tag === 'a') {
        // Check if paragraph wraps a standalone image
        const nestedImg = el.find('img').first();
        const text = el.text().replace(/\s+/g, ' ').trim();
        if (nestedImg.length > 0 && text.length < 25) {
          const rawSrc =
            nestedImg.attr('src') ||
            nestedImg.attr('data-src') ||
            nestedImg.attr('data-lazy-src') ||
            '';
          const safeSrc = sanitizeHttpUrl(rawSrc, finalUrl);
          if (safeSrc && isUsefulArticleImage(safeSrc) && !seenImages.has(safeSrc)) {
            seenImages.add(safeSrc);
            blocks.push({
              type: 'image',
              src: safeSrc,
              alt: (nestedImg.attr('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 200),
            });
          }
          return;
        }

        const linked=linkedText(child,2000);
        if((!linked.links.length&&text.length<12)||BOILERPLATE_TEXT_PATTERN.test(text)||!linked.text)return;
        if(!seenTexts.has(text)){seenTexts.add(text);blocks.push({type:'paragraph',...linked});}
        return;
      }

      // Recurse into generic structural wrappers
      if (['div', 'section', 'article', 'main', 'span'].includes(tag)) {
        walk(el);
      }
    });
  };

  walk(root);

  const extractedCharCount = blocks.reduce((acc, b) => {
    if (b.type === 'list' && b.items) return acc + b.items.join(' ').length;
    return acc + (b.text ? b.text.length : 0);
  }, 0);

  // Fallback to JSON-LD articleBody if DOM extraction yielded very little prose
  if (jsonLd.articleBody && !blocks.some(b=>b.type==='image'||b.links?.length||b.itemLinks?.some(l=>l.length)) && jsonLd.articleBody.length > Math.max(240, extractedCharCount * 1.4)) {
    const ldParagraphs = jsonLd.articleBody
      .split(/\n{2,}|\r\n\r\n/)
      .map((chunk) => chunk.replace(/\s+/g, ' ').trim())
      .filter((chunk) => chunk.length >= 25);

    if (ldParagraphs.length > 0) {
      blocks.length = 0;
      for (const p of ldParagraphs.slice(0, 120)) {
        blocks.push({ type: 'paragraph', text: p.slice(0, 2000) });
      }
    }
  }

  const fullProse = blocks
    .map((b) => (b.type === 'list' ? (b.items || []).join(' ') : b.text || ''))
    .join(' ');
  const wordCount = fullProse.split(/\s+/).filter(Boolean).length;
  const readMinutes = Math.max(1, Math.min(45, Math.ceil(wordCount / 190)));

  return {
    url: finalUrl,
    title: metaTitle ? metaTitle.replace(/\s+/g, ' ').trim().slice(0, 300) : undefined,
    author: metaAuthor ? metaAuthor.replace(/\s+/g, ' ').trim().slice(0, 80) : undefined,
    leadImageUrl: leadImageUrl || undefined,
    blocks,
    wordCount,
    readMinutes,
    source: blocks.some((b) => b.type === 'paragraph') ? 'full' : 'rss',
  };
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
  const cacheKey = canonicalFeedEndpoint(feedUrl);
  const cached = feedCache.get(cacheKey);
  if (!bypassCache && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return {...attachFeedMetadata(cached, feedId, sourceName, category, faviconUrl),fromCache:true};
  }

  let pending = inFlightFeeds.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      feedParseBackoff.assertReady(cacheKey);
      let result:{parsed:Awaited<ReturnType<typeof rssParser.parseString>>;finalUrl:string};
      try{
        result=await tryFeedSlash(cacheKey,async endpoint=>{
          const {text,finalUrl,contentType}=await fetchSourceText(endpoint,'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5');
          if(!looksLikeFeedXml(text,contentType))throw new InvalidRssEndpoint('Il documento non è un feed RSS/Atom valido.');
          try{return {parsed:await rssParser.parseString(text),finalUrl};}
          catch{throw new InvalidRssEndpoint('Il feed RSS non contiene XML valido.');}
        });
      }catch(error){throw annotateRetry(error,feedParseBackoff.failure(cacheKey,error));}
      const {parsed,finalUrl}=result;
      feedParseBackoff.success(cacheKey);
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

      const items = (parsed.items || []).slice(0, 80);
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
        articles: articles.slice(0, 60),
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
  let original:Awaited<ReturnType<typeof safeFetchText>>|undefined;
  const {text,finalUrl,contentType}=await tryFeedSlash(canonicalFeedEndpoint(inputUrl),async endpoint=>{
    const response=await safeFetchText(endpoint,'application/rss+xml, application/atom+xml, application/xml, text/html;q=0.9, */*;q=0.5');
    if(looksLikeFeedXml(response.text,response.contentType))return response;
    original??=response;
    throw new InvalidRssEndpoint('Il documento non è un feed RSS/Atom valido.');
  }).catch(error=>{if(original)return original;throw error;});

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
  const $ = loadHtmlSafe(text);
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

// --- Amazon Product Price Tracker Helpers ---

const AMAZON_CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const MAX_AMAZON_CACHE_ENTRIES = 80;
const AMAZON_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const AMAZON_RATE_LIMIT_MAX = 30;

const ALLOWED_AMAZON_HOST_RE =
  /^(?:www\.|smile\.|m\.)?amazon\.(?:it|com|de|fr|es|co\.uk|nl|be|se|pl|com\.br|ca|com\.mx|co\.jp|in|com\.au)$/i;
const ALLOWED_AMAZON_SHORT_HOST_RE = /^(?:www\.)?(?:amzn\.eu|amzn\.to|a\.co)$/i;

interface ServerAmazonCaptchaInfo {
  sessionId: string;
  imageUrl: string;
}

interface ServerAmazonCaptchaSession {
  domain: string;
  targetUrl: string;
  actionUrl: string;
  amzn: string;
  amznR: string;
  cookies: Record<string, string>;
  clientIp: string;
  createdAt: number;
}

interface ServerAmazonCookieEntry {
  cookies: Record<string, string>;
  updatedAt: number;
}

const AMAZON_CAPTCHA_TTL_MS = 10 * 60 * 1000;
const MAX_AMAZON_CAPTCHA_SESSIONS = 40;
const AMAZON_COOKIE_TTL_MS = 20 * 60 * 1000;
const MAX_AMAZON_COOKIE_ENTRIES = 60;
const amazonCaptchaSessions = new Map<string, ServerAmazonCaptchaSession>();
const amazonVerifiedCookies = new Map<string, ServerAmazonCookieEntry>();

interface ServerAmazonProductResult {
  ok: boolean;
  blocked?: boolean;
  asin: string;
  url: string;
  domain: string;
  title: string;
  imageUrl: string;
  price: number | null;
  listPrice: number | null;
  currency: string;
  availability: 'available' | 'out_of_stock' | 'unknown';
  captcha?: ServerAmazonCaptchaInfo;
  error?: string;
  fetchedAt: number;
}

const amazonCache = new Map<string, ServerAmazonProductResult>();
const amazonRateMap = new Map<string, { count: number; resetAt: number }>();

function checkAmazonRateLimit(clientKey: string): boolean {
  const now = Date.now();
  const entry = amazonRateMap.get(clientKey);
  if (!entry || now >= entry.resetAt) {
    amazonRateMap.set(clientKey, {
      count: 1,
      resetAt: now + AMAZON_RATE_LIMIT_WINDOW_MS,
    });
    if (amazonRateMap.size > 500) {
      for (const [k, v] of amazonRateMap.entries()) {
        if (now >= v.resetAt) amazonRateMap.delete(k);
      }
      while (amazonRateMap.size > 1000) {
        const oldest = amazonRateMap.keys().next().value;
        if (oldest === undefined) break;
        amazonRateMap.delete(oldest);
      }
    }
    return true;
  }
  if (entry.count >= AMAZON_RATE_LIMIT_MAX) {
    return false;
  }
  entry.count += 1;
  return true;
}

function isAllowedAmazonHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  return (
    ALLOWED_AMAZON_HOST_RE.test(lower) || ALLOWED_AMAZON_SHORT_HOST_RE.test(lower)
  );
}

function isFullAmazonStoreHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  return ALLOWED_AMAZON_HOST_RE.test(lower);
}

function extractAmazonAsinServer(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (/^[A-Z0-9]{10}$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const patterns = [
    /\/dp\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /\/gp\/product\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /\/gp\/aw\/d\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /\/gp\/offer-listing\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /\/product\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /[?&]asin=([A-Z0-9]{10})(?:[&#]|$)/i,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m?.[1]) return m[1].toUpperCase();
  }
  return null;
}

function canonicalAmazonDomain(hostname: string): string {
  const clean = hostname.toLowerCase().replace(/^(?:www|smile|m)\./, '');
  return isFullAmazonStoreHost(clean) ? clean : 'amazon.it';
}

function detectAmazonCurrency(domain: string, rawText: string): string {
  if (rawText.includes('£') || domain.endsWith('.co.uk')) return 'GBP';
  if (rawText.includes('$') && !rawText.includes('€')) {
    if (domain.endsWith('.ca')) return 'CAD';
    if (domain.endsWith('.com.au')) return 'AUD';
    if (domain.endsWith('.com.mx')) return 'MXN';
    return 'USD';
  }
  if (rawText.includes('¥') || domain.endsWith('.co.jp')) return 'JPY';
  if (rawText.includes('₹') || domain.endsWith('.in')) return 'INR';
  if (rawText.includes('R$') || domain.endsWith('.com.br')) return 'BRL';
  return 'EUR';
}

function extractSetCookiePairs(headers: Headers | http.IncomingHttpHeaders): Record<string, string> {
  const out: Record<string, string> = {};
  let list: string[];
  if (typeof (headers as Headers).get === 'function') {
    const h = headers as Headers;
    list =
      typeof (h as unknown as { getSetCookie?: () => string[] }).getSetCookie === 'function'
        ? (h as unknown as { getSetCookie: () => string[] }).getSetCookie()
        : (() => {
            const raw = h.get('set-cookie');
            return raw ? raw.split(/,(?=\s*[^;=,\s]+=)/g) : [];
          })();
  } else {
    const raw = (headers as http.IncomingHttpHeaders)['set-cookie'];
    list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  }
  for (const cookieStr of list) {
    const firstPart = cookieStr.split(';', 1)[0]?.trim();
    if (!firstPart) continue;
    const eq = firstPart.indexOf('=');
    if (eq <= 0) continue;
    const name = firstPart.slice(0, eq).trim();
    const val = firstPart.slice(eq + 1).trim();
    if (!name || name.length > 80 || val.length > 2048) continue;
    out[name] = val;
  }
  return out;
}

function buildCookieHeader(cookies: Record<string, string>): string {
  return Object.entries(cookies)
    .slice(0, 32)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

function pruneBoundedMap<T>(
  map: Map<string, T>,
  maxEntries: number,
  isExpired: (val: T) => boolean
): void {
  for (const [k, v] of map.entries()) {
    if (isExpired(v)) map.delete(k);
  }
  while (map.size > maxEntries) {
    const firstKey = map.keys().next().value;
    if (firstKey === undefined) break;
    map.delete(firstKey);
  }
}

function getVerifiedAmazonCookies(
  clientIp: string,
  domain: string
): Record<string, string> {
  const key = `${clientIp}:${domain}`;
  const entry = amazonVerifiedCookies.get(key);
  if (!entry) return {};
  if (Date.now() - entry.updatedAt > AMAZON_COOKIE_TTL_MS) {
    amazonVerifiedCookies.delete(key);
    return {};
  }
  return { ...entry.cookies };
}

function saveVerifiedAmazonCookies(
  clientIp: string,
  domain: string,
  cookies: Record<string, string>
): void {
  if (Object.keys(cookies).length === 0) return;
  const key = `${clientIp}:${domain}`;
  amazonVerifiedCookies.set(key, {
    cookies: { ...cookies },
    updatedAt: Date.now(),
  });
  pruneBoundedMap(
    amazonVerifiedCookies,
    MAX_AMAZON_COOKIE_ENTRIES,
    (v) => Date.now() - v.updatedAt > AMAZON_COOKIE_TTL_MS
  );
}

async function safeFetchAmazonHtml(
  initialUrl: string,
  initialCookies?: Record<string, string>
): Promise<{
  text: string;
  finalUrl: string;
  status: number;
  cookies: Record<string, string>;
}> {
  let target = await validateExternalUrl(initialUrl);
  if (!isAllowedAmazonHost(target.url.hostname)) {
    throw new Error(
      'Inserisci un link valido di Amazon (es. https://www.amazon.it/dp/… oppure amzn.eu/…).'
    );
  }
  const jar: Record<string, string> = initialCookies ? { ...initialCookies } : {};

  for (let hop = 0; hop <= 5; hop++) {
    const reqHeaders: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      Accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7',
      'Cache-Control': 'no-cache',
    };
    const cookieHeader = buildCookieHeader(jar);
    if (cookieHeader) {
      reqHeaders.Cookie = cookieHeader;
    }

    let response: PinnedHttpResponse;
    try {
      response = await pinnedHttpGet(target, reqHeaders, 10000, MAX_RESPONSE_BYTES, {
        allowOversizedPartial: true,
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes('Timeout')) {
        throw new Error('Timeout durante il caricamento della pagina Amazon.');
      }
      throw new Error('Impossibile contattare Amazon in questo momento.');
    }

    Object.assign(jar, extractSetCookiePairs(response.headers));

    if (response.status >= 300 && response.status < 400) {
      const rawLocation = response.headers.location;
      const location = Array.isArray(rawLocation) ? rawLocation[0] : rawLocation;
      if (!location || hop === 5) {
        throw new Error('Troppi reindirizzamenti dal link Amazon.');
      }
      const nextUrl = new URL(location, target.url.toString()).toString();
      const validatedNext = await validateExternalUrl(nextUrl);
      if (!isAllowedAmazonHost(validatedNext.url.hostname)) {
        throw new Error('Il link reindirizza fuori dai domini ufficiali Amazon.');
      }
      target = validatedNext;
      continue;
    }

    if (response.status === 404) {
      throw new Error('Prodotto non trovato su Amazon (errore 404).');
    }

    return {
      text: response.body,
      finalUrl: target.url.toString(),
      status: response.status,
      cookies: jar,
    };
  }

  throw new Error('Impossibile leggere la pagina del prodotto Amazon.');
}

function isAmazonImageHost(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const h = u.hostname.toLowerCase();
    return (
      h === 'm.media-amazon.com' ||
      h.endsWith('.media-amazon.com') ||
      h.endsWith('.ssl-images-amazon.com') ||
      h.endsWith('.images-amazon.com')
    );
  } catch {
    return false;
  }
}

function buildAmazonCdnImageUrl(asin: string, domain: string): string {
  const cleanAsin = asin.trim().toUpperCase();
  if (!/^[A-Z0-9]{10}$/.test(cleanAsin)) return '';
  const d = domain.toLowerCase();
  const host =
    d.endsWith('.co.jp') || d.endsWith('.in') || d.endsWith('.com.au') || d.endsWith('.sg')
      ? 'images-fe.ssl-images-amazon.com'
      : d.endsWith('.com') || d.endsWith('.ca') || d.endsWith('.com.mx') || d.endsWith('.com.br')
        ? 'images-na.ssl-images-amazon.com'
        : 'images-eu.ssl-images-amazon.com';
  return `https://${host}/images/P/${cleanAsin}.01.LZZZZZZZ.jpg`;
}

function extractAmazonCaptchaChallenge(
  html: string,
  finalUrl: string,
  domain: string,
  cookies: Record<string, string>,
  clientIp: string
): ServerAmazonCaptchaInfo | undefined {
  const $ = loadHtmlSafe(html);
  const form = $('form[action*="validateCaptcha"]').first();
  if (!form.length) return undefined;

  const rawAction = form.attr('action') || '/errors/validateCaptcha';
  const rawImg =
    form.find('img[src*="captcha"]').first().attr('src') ||
    form.find('img[src]').first().attr('src') ||
    $('img[src*="images-amazon.com/captcha"]').first().attr('src') ||
    '';
  const safeImg = sanitizeHttpUrl(rawImg, finalUrl);
  if (!safeImg || !isAmazonImageHost(safeImg)) return undefined;

  let actionUrl = '';
  try {
    const resolvedAction = new URL(rawAction, finalUrl);
    if (
      (resolvedAction.protocol === 'https:' || resolvedAction.protocol === 'http:') &&
      isAllowedAmazonHost(resolvedAction.hostname)
    ) {
      actionUrl = resolvedAction.toString();
    }
  } catch {
    return undefined;
  }
  if (!actionUrl) return undefined;

  const amzn = form.find('input[name="amzn"]').attr('value') || '';
  const amznR = form.find('input[name="amzn-r"]').attr('value') || '/';
  if (!amzn) return undefined;

  const sessionId = crypto.randomBytes(16).toString('hex');
  amazonCaptchaSessions.set(sessionId, {
    domain,
    targetUrl: finalUrl,
    actionUrl,
    amzn,
    amznR,
    cookies: { ...cookies },
    clientIp,
    createdAt: Date.now(),
  });
  pruneBoundedMap(
    amazonCaptchaSessions,
    MAX_AMAZON_CAPTCHA_SESSIONS,
    (s) => Date.now() - s.createdAt > AMAZON_CAPTCHA_TTL_MS
  );

  return { sessionId, imageUrl: safeImg };
}

export function parseAmazonProductHtmlServer(
  html: string,
  finalUrl: string,
  httpStatus: number,
  options?: { cookies?: Record<string, string>; clientIp?: string }
): ServerAmazonProductResult {
  const parsedUrl = new URL(finalUrl);
  const domain = canonicalAmazonDomain(parsedUrl.hostname);
  const asin = extractAmazonAsinServer(finalUrl) || '';
  const canonicalUrl = asin ? `https://www.${domain}/dp/${asin}` : finalUrl;
  const cdnFallbackImg = buildAmazonCdnImageUrl(asin, domain);

  const lowerHead = html.slice(0, 60000).toLowerCase();
  const isCaptcha =
    httpStatus === 503 ||
    httpStatus === 429 ||
    lowerHead.includes('validatecaptcha') ||
    lowerHead.includes('opps, siamo spiacenti') ||
    lowerHead.includes('type the characters you see in this image') ||
    lowerHead.includes('digita i caratteri che vedi in questa immagine') ||
    lowerHead.includes('/errors/validatecaptcha');

  if (isCaptcha && !html.includes('productTitle') && !html.includes('corePrice')) {
    const captcha = extractAmazonCaptchaChallenge(
      html,
      finalUrl,
      domain,
      options?.cookies || {},
      options?.clientIp || 'unknown'
    );
    return {
      ok: false,
      blocked: true,
      asin,
      url: canonicalUrl,
      domain,
      title: '',
      imageUrl: cdnFallbackImg,
      price: null,
      listPrice: null,
      currency: detectAmazonCurrency(domain, ''),
      availability: 'unknown',
      captcha,
      error: captcha
        ? 'Amazon richiede una verifica anti-bot. Inserisci i caratteri mostrati qui sotto.'
        : 'Amazon ha richiesto una verifica non visualizzabile qui. Apri la pagina su Amazon nel browser esterno.',
      fetchedAt: Date.now(),
    };
  }

  const $ = loadHtmlSafe(html);

  const rawTitle =
    $('#productTitle').first().text() ||
    $('#title').first().text() ||
    $('meta[property="og:title"]').attr('content') ||
    $('meta[name="title"]').attr('content') ||
    '';
  const title = rawTitle
    .replace(/\s+/g, ' ')
    .replace(/\s*[:|-]\s*Amazon\.\S+.*$/i, '')
    .trim()
    .slice(0, 260);

  let imageUrl = '';
  const imgSelectors = ['#landingImage', '#imgBlkFront', '#ebooksImgBlkFront', '#main-image', '#imgTagWrapperId img'];
  for (const sel of imgSelectors) {
    const el = $(sel).first();
    if (!el.length) continue;
    const hires = el.attr('data-old-hires') || el.attr('data-zoom-hires') || '';
    if (hires) {
      const cand = sanitizeHttpUrl(hires, finalUrl);
      if (cand) {
        imageUrl = cand;
        break;
      }
    }
    const dynamicJson = el.attr('data-a-dynamic-image') || '';
    if (dynamicJson) {
      try {
        const parsedImgs = JSON.parse(dynamicJson) as Record<string, number[]>;
        const best = Object.entries(parsedImgs).sort(
          (a, b) => (b[1]?.[0] || 0) - (a[1]?.[0] || 0)
        )[0];
        if (best?.[0]) {
          const cand = sanitizeHttpUrl(best[0], finalUrl);
          if (cand) {
            imageUrl = cand;
            break;
          }
        }
      } catch {
        // Ignore malformed dynamic image map
      }
    }
    const srcAttr = el.attr('src') || '';
    if (srcAttr && !srcAttr.startsWith('data:')) {
      const cand = sanitizeHttpUrl(srcAttr, finalUrl);
      if (cand && !cand.includes('transparent-pixel') && !cand.includes('grey-pixel')) {
        imageUrl = cand;
        break;
      }
    }
  }
  if (!imageUrl) {
    for (const metaRaw of [
      $('meta[property="og:image:secure_url"]').attr('content'),
      $('meta[property="og:image"]').attr('content'),
      $('meta[name="twitter:image"]').attr('content'),
    ]) {
      const cand = sanitizeHttpUrl(metaRaw, finalUrl);
      if (cand && !cand.includes('transparent-pixel') && !cand.includes('grey-pixel')) {
        imageUrl = cand;
        break;
      }
    }
  }
  if (!imageUrl) {
    for (const el of $('script[type="application/ld+json"]').toArray()) {
      const rawJson = $(el).text().trim();
      if (!rawJson || rawJson.length > 200_000) continue;
      try {
        const parsed = JSON.parse(rawJson) as Record<string, unknown>;
        const imgField = parsed.image;
        const firstImg =
          typeof imgField === 'string'
            ? imgField
            : Array.isArray(imgField) && typeof imgField[0] === 'string'
              ? imgField[0]
              : '';
        if (firstImg) {
          const cand = sanitizeHttpUrl(firstImg, finalUrl);
          if (cand) {
            imageUrl = cand;
            break;
          }
        }
      } catch {
        // Ignore malformed JSON-LD
      }
    }
  }
  if (!imageUrl) {
    const scriptImgMatch = html.match(
      /"(?:hiRes|large|mainUrl)"\s*:\s*"(https:\/\/(?:m\.media-amazon\.com|images-[a-z]+\.ssl-images-amazon\.com)\/images\/I\/[^"\\]+)"/i
    );
    if (scriptImgMatch?.[1] && isAmazonImageHost(scriptImgMatch[1])) {
      imageUrl = sanitizeHttpUrl(scriptImgMatch[1], finalUrl);
    }
  }
  if (!imageUrl && cdnFallbackImg) {
    imageUrl = cdnFallbackImg;
  }

  // Same priority and validation as the Android browser parser.
  let rawMatchedPrice = '';
  let price: number | null = null;
  for (const selector of AMAZON_PRICE_SELECTORS) {
    const element = $(selector).first();
    if (!element.length || element.closest('.pricePerUnit, .a-text-price, .basisPrice').length) continue;
    const text = element.text();
    const candidate = parseAmazonOfferPrice(text);
    if (candidate !== null) { price = candidate; rawMatchedPrice = text; break; }
  }
  if (price === null) {
    for (const selector of AMAZON_SPLIT_PRICE_SELECTORS) {
      const scope = $(selector).first();
      if (!scope.length || scope.closest('.pricePerUnit, .a-text-price, .basisPrice').length) continue;
      const candidate = parseAmazonSplitPrice(scope.find('.a-price-whole').first().text(), scope.find('.a-price-fraction').first().text());
      if (candidate !== null) { price = candidate; rawMatchedPrice = scope.text(); break; }
    }
  }

  // Try hidden twister / JSON-LD offers fallback
  if (price === null) {
    const twisterVal = $('#twister-plus-price-data-price').first().attr('value');
    const twisterNum = parseAmazonOfferPrice(twisterVal);
    if (twisterNum !== null) {
      price = twisterNum;
    }
  }

  if (price === null) {
    $('script[type="application/ld+json"]').each((_, el) => {
      if (price !== null) return;
      const rawJson = $(el).contents().text().trim();
      if (!rawJson || rawJson.length > 150000) return;
      try {
        const parsed = JSON.parse(rawJson) as Record<string, unknown>;
        const offers = parsed.offers as
          | Record<string, unknown>
          | Array<Record<string, unknown>>
          | undefined;
        const firstOffer = Array.isArray(offers) ? (offers.length === 1 ? offers[0] : undefined) : offers;
        if (parsed["@type"] !== "Product" || (typeof parsed.sku === "string" && asin && parsed.sku.toUpperCase() !== asin)) return;
        if (firstOffer && firstOffer.price !== undefined) {
          const parsedVal = parseAmazonOfferPrice(String(firstOffer.price));
          if (parsedVal !== null) {
            price = parsedVal;
          }
        }
      } catch {
        // Ignore malformed JSON-LD
      }
    });
  }

  // List / strikethrough price (optional)
  const listCandidates = [
    $('#corePriceDisplay_desktop_feature_div .basisPrice .a-offscreen').first().text(),
    $('#corePrice_mobile_feature_div .basisPrice .a-offscreen').first().text(),
    $('#corePriceDisplay_desktop_feature_div .a-text-price .a-offscreen').first().text(),
    $('.priceBlockStrikePriceString').first().text(),
  ];
  let listPrice: number | null = null;
  for (const cand of listCandidates) {
    const num = parseAmazonOfferPrice(cand);
    if (num !== null && (price === null || num > price)) {
      listPrice = num;
      break;
    }
  }

  const availText = $('#availability').first().text().toLowerCase();
  let availability: 'available' | 'out_of_stock' | 'unknown' = 'unknown';
  if (
    availText.includes('non disponibile') ||
    availText.includes('currently unavailable') ||
    availText.includes('esaurito') ||
    availText.includes('out of stock')
  ) {
    availability = 'out_of_stock';
  } else if (
    availText.includes('disponibilità immediata') ||
    availText.includes('in stock') ||
    availText.includes('disponibile')
  ) {
    availability = 'available';
  }

  const currency = detectAmazonCurrency(domain, rawMatchedPrice);

  if (!title && price === null) {
    return {
      ok: false,
      blocked: true,
      asin,
      url: canonicalUrl,
      domain,
      title: '',
      imageUrl,
      price: null,
      listPrice: null,
      currency,
      availability,
      error:
        'Non è stato possibile leggere automaticamente il prezzo da questa pagina Amazon. Puoi aggiungerlo manualmente per iniziare a monitorarlo.',
      fetchedAt: Date.now(),
    };
  }

  return {
    ok: true,
    asin,
    url: canonicalUrl,
    domain,
    title: title || (asin ? `Prodotto Amazon (${asin})` : 'Prodotto Amazon'),
    imageUrl,
    price,
    listPrice,
    currency,
    availability,
    fetchedAt: Date.now(),
  };
}

// --- Express App ---

const ALLOWED_CAPACITOR_ORIGINS = new Set([
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
]);

function parseTrustProxyEnv(): boolean | number {
  const raw = (process.env.TRUST_PROXY ?? '').trim().toLowerCase();
  if (!raw) return 1;
  if (raw === 'false' || raw === '0') return false;
  if (raw === 'true') return 1;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 10) : 1;
}

function getExtraAllowedOrigins(): Set<string> {
  const out = new Set<string>();
  const addOrigin = (candidate: string | undefined) => {
    if (!candidate) return;
    const trimmed = candidate.trim();
    if (!trimmed) return;
    try {
      out.add(new URL(trimmed).origin.toLowerCase());
    } catch {
      // Ignore malformed origin entry
    }
  };
  addOrigin(process.env.APP_URL);
  const extra = (process.env.TTS_ALLOWED_ORIGINS || '').split(',');
  for (const item of extra) {
    addOrigin(item);
  }
  return out;
}

const EXTRA_ALLOWED_ORIGINS = getExtraAllowedOrigins();

function isTrustedOrigin(originCandidate: string, req: express.Request): boolean {
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(originCandidate);
  } catch {
    return false;
  }
  const normalized = parsedOrigin.origin.toLowerCase();
  if (ALLOWED_CAPACITOR_ORIGINS.has(normalized) || EXTRA_ALLOWED_ORIGINS.has(normalized)) {
    return true;
  }
  const rawHost = (req.headers['x-forwarded-host'] || req.headers.host || '').toString();
  const requestHost = rawHost.split(',')[0]?.trim().toLowerCase();
  if (requestHost && parsedOrigin.host.toLowerCase() === requestHost) {
    return true;
  }
  return false;
}

function isAllowedTtsRequest(req: express.Request): boolean {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (origin) {
    return isTrustedOrigin(origin, req);
  }
  const referer = typeof req.headers.referer === 'string' ? req.headers.referer.trim() : '';
  if (referer) {
    return isTrustedOrigin(referer, req);
  }
  // Reject bare external scripts without Origin, Referer, or app client header
  return req.headers['x-feedmiao-client'] === '1';
}

async function startServer() {
  const app = express();
  app.set('trust proxy', parseTrustProxyEnv());
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '100kb' }));

  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use(['/api/rss', '/api/telegram', '/api/tts', '/api/amazon', '/api/weather-lite'], (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_CAPACITOR_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-FeedMiao-Client');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  app.use(['/api/rss', '/api/telegram'], (req, res, next) => {
    if (!allowFetchRequest(req.ip || 'unknown')) {
      res.setHeader('Retry-After', '60');
      res.status(429).json({ error: 'Troppe richieste. Riprova tra un minuto.' });
      return;
    }
    next();
  });

  app.get('/api/weather-lite', metProxy);
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Synthesize natural Italian speech using Gemini TTS (server-side only)
  app.post('/api/tts/speak', async (req, res) => {
    if(!AI_EDITORIAL_PROVENANCE_ENABLED){res.status(403).json({error:EDITORIAL_BLOCKED,code:'EDITORIAL_PERMISSION_REQUIRED'});return;}
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Voce AI non configurata sul server.',
        code: 'TTS_UNAVAILABLE',
      });
      return;
    }

    if (!isAllowedTtsRequest(req)) {
      res.status(403).json({
        error: 'Richiesta non autorizzata per il servizio vocale.',
        code: 'TTS_FORBIDDEN',
      });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rateCheck = checkTtsRateLimit(clientIp);
    if (!rateCheck.ok) {
      res.status(429).json({
        error:
          rateCheck.reason === 'global'
            ? 'Servizio vocale temporaneamente molto richiesto. Riprova più tardi.'
            : 'Troppe richieste vocali ravvicinate. Riprova tra qualche secondo.',
      });
      return;
    }

    const rawText = typeof req.body?.text === 'string' ? req.body.text : '';
    const cleanText = rawText.replace(/\s+/g, ' ').trim();
    if (!cleanText) {
      res.status(400).json({ error: 'Testo da leggere mancante.' });
      return;
    }
    const safeText = cleanText.slice(0, MAX_TTS_TEXT_CHARS);

    const requestedVoice = typeof req.body?.voice === 'string' ? req.body.voice.trim() : '';
    const selectedVoice = Object.prototype.hasOwnProperty.call(TTS_VOICE_STYLES, requestedVoice)
      ? requestedVoice
      : 'Kore';
    const styleHint = TTS_VOICE_STYLES[selectedVoice];

    const cacheKey = crypto
      .createHash('sha256')
      .update(`${selectedVoice}|${safeText}`)
      .digest('hex');

    const cached = ttsCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < TTS_CACHE_TTL_MS) {
      res.setHeader('Cache-Control', 'private, max-age=1800');
      res.json({
        audioBase64: cached.audioBase64,
        mimeType: 'audio/wav',
        voice: selectedVoice,
      });
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: safeText,
            annotations: [
              {
                type: 'speech_metadata',
                style: styleHint,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'it-IT',
              voice: selectedVoice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({
          error: 'Impossibile generare la voce in questo momento.',
        });
        return;
      }

      setBoundedCache(
        ttsCache,
        cacheKey,
        { audioBase64: audio.data, fetchedAt: Date.now() },
        MAX_TTS_CACHE_ENTRIES,
        TTS_CACHE_TTL_MS
      );

      res.setHeader('Cache-Control', 'private, max-age=1800');
      res.json({
        audioBase64: audio.data,
        mimeType: 'audio/wav',
        voice: selectedVoice,
      });
    } catch (err) {
      const status =
        err && typeof err === 'object' && 'status' in err
          ? Number((err as { status?: unknown }).status)
          : 0;
      const msg =
        err instanceof Error ? err.message.toLowerCase() : '';
      const isCreditsError =
        status === 402 ||
        msg.includes('prepayment') ||
        msg.includes('depleted') ||
        msg.includes('billing');
      if (isCreditsError) {
        res.status(402).json({
          error: 'Crediti API vocali esauriti sul progetto.',
          code: 'TTS_CREDITS_DEPLETED',
        });
        return;
      }
      res.status(502).json({
        error: 'Errore temporaneo durante la sintesi vocale AI.',
        code: 'TTS_ERROR',
      });
    }
  });

  // Discover an RSS/Atom feed from any site URL or direct feed URL
  app.post('/api/rss/discover', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    if (!rawUrl.trim()) {
      res.status(400).json({ error: 'Inserisci un indirizzo web o un link RSS.' });
      return;
    }

    try {
      const discovered = canFetchEditorialFeed(rawUrl)?await discoverFeedFromUrl(rawUrl):referenceDiscovery(rawUrl);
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
      validatedAt?: string;
      fromCache?: boolean;
      retryAt?: string;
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
          if(!canFetchEditorialFeed(url))throw Error(EDITORIAL_BLOCKED);
          const parsed = await fetchAndParseFeed(
            feedId,
            url,
            name,
            siteUrl,
            category,
            faviconUrl,
            bypassCache
          );
          feedStatuses.push({ feedId, ok: true, count: parsed.articles.length, validatedAt:new Date(parsed.fetchedAt).toISOString(), fromCache:parsed.fromCache===true });
          return parsed.articles.map(a=>restrictArticle(a));
        } catch (err) {
          feedStatuses.push({
            feedId,
            ok: false,
            count: 0,
            error: err instanceof Error ? err.message : 'Errore nel caricamento del feed.',
            retryAt:retryAtForError(err),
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
      articles: merged.slice(0,400),
      feedStatuses,
      fetchedAt: new Date().toISOString(),
    });
  });

  // Safe, bounded metadata lookup; backward-compatible imageUrl plus alternatives.
  app.get('/api/rss/og-image', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl || rawUrl.length > 1000) {
      res.status(400).json({imageUrl:'',imageCandidates:[]});return;
    }
    if(!canUseArticle(rawUrl,'images')){res.status(403).json({imageUrl:'',imageCandidates:[],error:EDITORIAL_BLOCKED});return;}
    // A deliberate retry may revalidate stale metadata, but never repeatedly bypass a fresh response.
    const refresh=req.query.refresh==='1';
    const cached=ogImageCache.get(rawUrl,entry=>!refresh||Date.now()-entry.fetchedAt<60_000);
    if(cached){
      res.json({imageUrl:cached.urls[0]||'',imageCandidates:cached.urls});return;
    }
    try{
      const urls=await ogImageRequests.run(rawUrl,async()=>{
        const {text,finalUrl}=await safeFetchText(rawUrl,'text/html,*/*;q=0.5');
        const $=loadHtmlSafe(text.slice(0,140_000));
        const raw:unknown[]=[];
        const selectors=['meta[property="og:image:secure_url"]','meta[property="og:image"]','meta[property="og:image:url"]','meta[name="twitter:image"]','meta[property="twitter:image"]','meta[name="twitter:image:src"]','meta[itemprop="image"]'];
        for(const selector of selectors)for(const el of $(selector).toArray().slice(0,6))raw.push($(el).attr('content'));
        raw.push($('link[rel="image_src"]').attr('href'));
        for(const el of $('script[type="application/ld+json"]').toArray().slice(0,12))raw.push(...jsonLdCoverValues($(el).text()));
        for(const el of $('article img, main img, .entry-content img, .post-content img').toArray().slice(0,12)){
          const img=$(el),w=Number(img.attr('width')||0),h=Number(img.attr('height')||0);
          if((w>0&&w<60)||(h>0&&h<60))continue;
          raw.push(img.attr('data-src'),img.attr('data-lazy-src'),img.attr('data-original'),pickBestServerSrcset(img.attr('data-srcset')||img.attr('srcset'),finalUrl),img.attr('src'));
        }
        const urls=collectCoverCandidates(raw,finalUrl);
        ogImageCache.set(rawUrl,{urls,fetchedAt:Date.now()},urls.length?OG_CACHE_TTL_MS:15*60_000,128+2*(rawUrl.length+urls.reduce((sum,url)=>sum+url.length,0)));
        return urls;
      });
      res.json({imageUrl:urls[0]||'',imageCandidates:urls});
    }catch{
      res.status(502).json({imageUrl:'',imageCandidates:[]});
    }
  });

  // Safe full-article content extractor for reading complete articles inside the app
  app.post('/api/rss/article', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl || rawUrl.length > 1000) {
      res.status(400).json({ error: 'Indirizzo articolo non valido.' });
      return;
    }

    if(!canUseArticle(rawUrl,'fullText')){res.status(403).json({error:EDITORIAL_BLOCKED});return;}
    const cached = articleCache.get(rawUrl);
    if (cached && Date.now() - cached.fetchedAt < ARTICLE_CACHE_TTL_MS) {
      res.json(cached.data);
      return;
    }

    try {
      const { text, finalUrl } = await safeFetchText(
        rawUrl,
        'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'
      );
      const extracted = extractFullArticleFromHtml(text, finalUrl);
      setBoundedCache(
        articleCache,
        rawUrl,
        { data: extracted, fetchedAt: Date.now() },
        MAX_ARTICLE_CACHE_ENTRIES,
        ARTICLE_CACHE_TTL_MS
      );
      res.json(extracted);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Impossibile caricare il testo completo di questo articolo.';
      res.status(502).json({ error: message });
    }
  });

  // Fetch public Telegram channel web preview (https://t.me/s/<username>)
  app.post('/api/telegram/channel', async (req, res) => {
    const rawChannel = typeof req.body?.channel === 'string' ? req.body.channel : '';
    const forceRefresh = req.body?.forceRefresh === true;
    const category =
      typeof req.body?.category === 'string' && req.body.category.trim()
        ? req.body.category.trim().slice(0, 40)
        : 'Telegram';

    const username = normalizeTelegramUsernameServer(rawChannel);
    if (!username) {
      res.status(400).json({
        error: 'Inserisci un nome canale o link Telegram pubblico valido (es. @nomecanale o https://t.me/nomecanale).',
      });
      return;
    }

    const cached = telegramCache.get(username);
    if (
      !forceRefresh &&
      cached &&
      Date.now() - cached.fetchedAt < TELEGRAM_CACHE_TTL_MS
    ) {
      res.json({
        ...cached,
        articles: cached.articles.map((art) => ({ ...art, category })),
        fetchedAt: new Date(cached.fetchedAt).toISOString(),
      });
      return;
    }

    try {
      const parsed=await telegramRequests.run(username,async()=>{
        const previewUrl = `https://t.me/s/${username}`;
        const { text } = await fetchSourceText(
          previewUrl, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'
        );
        const result = parseTelegramChannelHtmlServer(text, username, category);
        setBoundedCache(telegramCache,username,result,MAX_TELEGRAM_CACHE_ENTRIES,TELEGRAM_CACHE_TTL_MS);
        return result;
      });
      res.json({
        ...parsed,
        articles: parsed.articles.map(art=>({...art,category})),
        fetchedAt: new Date(parsed.fetchedAt).toISOString(),
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Impossibile caricare il canale Telegram.';
      const retryAt=retryAtForError(err);
      if(retryAt)res.setHeader('Retry-After',String(Math.max(1,Math.ceil((Date.parse(retryAt)-Date.now())/1000))));
      res.status(err instanceof BackoffError ? 429 : 502).json({ error: message, retryAt, httpStatus:err instanceof RequestFailure?err.status:undefined });
    }
  });

  // Read public Telegram channels listed in a shared folder link (https://t.me/addlist/<code>)
  app.post('/api/telegram/import-folder', async (req, res) => {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url : '';
    const folderUrl = normalizeTelegramFolderUrlServer(rawUrl);
    if (!folderUrl) {
      res.status(400).json({
        error: 'Inserisci un link di cartella Telegram valido (es. https://t.me/addlist/...).',
      });
      return;
    }

    try {
      const { text } = await safeFetchText(
        folderUrl,
        'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'
      );
      const $ = loadHtmlSafe(text.slice(0, 300_000));
      const found = new Map<string, { username: string; name: string }>();

      const candidates = $(
        '.tgme_page_chat_list a[href], .tgme_chat_item a[href], .tgme_page_widget a[href], .tgme_page_extra a[href], a[href^="https://t.me/"], a[href^="http://t.me/"], a[href^="https://telegram.me/"]'
      );
      candidates.each((_, el) => {
        if (found.size >= 150) return;
        const href = ($(el).attr('href') || '').trim();
        if (!href || /\/addlist\//i.test(href) || /\/c\/\d+/i.test(href)) return;
        const username = normalizeTelegramUsernameServer(href);
        if (!username || RESERVED_TELEGRAM_HANDLES.has(username)) return;

        const container = $(el).closest('.tgme_chat_item, li, div');
        const labelRaw = (
          container.find('.tgme_chat_item_title, .tgme_page_title').first().text() ||
          $(el).text() ||
          ''
        )
          .replace(/\s+/g, ' ')
          .replace(/^@+/, '')
          .trim()
          .slice(0, 120);
        const name =
          !labelRaw ||
          labelRaw.toLowerCase() === username ||
          /^https?:\/\//i.test(labelRaw) ||
          /^(t\.me|telegram\.me|telegram\.dog)\//i.test(labelRaw)
            ? `@${username}`
            : labelRaw;

        const existing = found.get(username);
        if (!existing) {
          found.set(username, { username, name });
        } else if (existing.name === `@${username}` && name !== `@${username}`) {
          existing.name = name;
        }
      });

      const channels = Array.from(found.values());
      if (channels.length === 0) {
        res.status(422).json({
          error:
            'Telegram non mostra l’elenco pubblico dei canali di questa cartella sul web. Esporta i dati da Telegram Desktop (JSON/HTML) oppure incolla i link o i nomi @canale nella scheda Elenco.',
        });
        return;
      }

      res.json({ channels, privateSkippedCount: 0 });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Impossibile leggere la cartella Telegram.';
      res.status(502).json({ error: message });
    }
  });

  // Fetch current price & metadata of an Amazon product page
  app.post('/api/amazon/product', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkAmazonRateLimit(clientIp)) {
      res.status(429).json({
        ok: false,
        error: 'Troppi controlli ravvicinati su Amazon. Riprova tra qualche secondo.',
      });
      return;
    }

    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    const forceRefresh = req.body?.forceRefresh === true;
    if (!rawUrl || rawUrl.length > 1000) {
      res.status(400).json({
        ok: false,
        error: 'Incolla un link prodotto Amazon valido (es. https://www.amazon.it/dp/…).',
      });
      return;
    }

    let candidateUrl = rawUrl;
    if (/^[A-Z0-9]{10}$/i.test(candidateUrl)) {
      candidateUrl = `https://www.amazon.it/dp/${candidateUrl.toUpperCase()}`;
    } else if (!/^https?:\/\//i.test(candidateUrl)) {
      candidateUrl = `https://${candidateUrl}`;
    }

    let parsedHost: string;
    try {
      const parsed = new URL(candidateUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Protocollo non valido.');
      }
      parsedHost = parsed.hostname;
    } catch {
      res.status(400).json({
        ok: false,
        error: 'Formato del link non valido.',
      });
      return;
    }

    if (!isAllowedAmazonHost(parsedHost)) {
      res.status(400).json({
        ok: false,
        error:
          'Sono supportati solo link ufficiali Amazon (amazon.it, amazon.com, amazon.de, amazon.fr, amazon.es, amazon.co.uk, amzn.eu, amzn.to).',
      });
      return;
    }

    const cacheAsin = extractAmazonAsinServer(candidateUrl);
    const cacheKey = cacheAsin
      ? `${canonicalAmazonDomain(parsedHost)}:${cacheAsin}`
      : candidateUrl;

    const cached = amazonCache.get(cacheKey);
    if (
      !forceRefresh &&
      cached &&
      cached.ok && cached.price !== null &&
      Date.now() - cached.fetchedAt < AMAZON_CACHE_TTL_MS
    ) {
      res.json({
        ...cached,
        fetchedAt: new Date(cached.fetchedAt).toISOString(),
      });
      return;
    }

    try {
      const targetDomain = canonicalAmazonDomain(parsedHost);
      const savedCookies = getVerifiedAmazonCookies(clientIp, targetDomain);
      const { text, finalUrl, status, cookies } = await safeFetchAmazonHtml(
        candidateUrl,
        savedCookies
      );
      const parsed = parseAmazonProductHtmlServer(text, finalUrl, status, {
        cookies,
        clientIp,
      });
      if (parsed.ok) {
        saveVerifiedAmazonCookies(clientIp, parsed.domain, cookies);
        if (parsed.price !== null) setBoundedCache(
          amazonCache,
          parsed.asin ? `${parsed.domain}:${parsed.asin}` : cacheKey,
          parsed,
          MAX_AMAZON_CACHE_ENTRIES,
          AMAZON_CACHE_TTL_MS
        );
      }
      res.status(parsed.ok ? 200 : parsed.blocked ? 423 : 502).json({
        ...parsed,
        fetchedAt: new Date(parsed.fetchedAt).toISOString(),
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Impossibile controllare il prezzo su Amazon in questo momento.';
      res.status(502).json({ ok: false, error: message });
    }
  });

  // Submit Amazon anti-bot CAPTCHA solution inside the app
  app.post('/api/amazon/verify-captcha', async (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkAmazonRateLimit(clientIp)) {
      res.status(429).json({
        ok: false,
        error: 'Troppi tentativi ravvicinati. Riprova tra qualche secondo.',
      });
      return;
    }

    const sessionId =
      typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const answer = typeof req.body?.answer === 'string' ? req.body.answer.trim() : '';
    if (!/^[a-f0-9]{32}$/.test(sessionId)) {
      res.status(400).json({ ok: false, error: 'Sessione di verifica non valida.' });
      return;
    }
    if (!answer || answer.length > 20) {
      res.status(400).json({ ok: false, error: 'Inserisci i caratteri mostrati nell’immagine.' });
      return;
    }

    const session = amazonCaptchaSessions.get(sessionId);
    amazonCaptchaSessions.delete(sessionId);
    if (
      !session ||
      session.clientIp !== clientIp ||
      Date.now() - session.createdAt > AMAZON_CAPTCHA_TTL_MS
    ) {
      res.status(410).json({
        ok: false,
        blocked: true,
        error: 'La verifica è scaduta. Riprova il controllo del prodotto.',
      });
      return;
    }

    try {
      const submitUrl = new URL(session.actionUrl);
      if (!isAllowedAmazonHost(submitUrl.hostname)) {
        throw new Error('Destinazione di verifica non consentita.');
      }
      submitUrl.searchParams.set('amzn', session.amzn);
      submitUrl.searchParams.set('amzn-r', session.amznR);
      submitUrl.searchParams.set('field-keywords', answer);

      const { text, finalUrl, status, cookies } = await safeFetchAmazonHtml(
        submitUrl.toString(),
        session.cookies
      );
      const parsed = parseAmazonProductHtmlServer(text, finalUrl, status, {
        cookies,
        clientIp,
      });
      if (parsed.ok) {
        saveVerifiedAmazonCookies(clientIp, parsed.domain, cookies);
        if (parsed.price !== null) setBoundedCache(
          amazonCache,
          parsed.asin ? `${parsed.domain}:${parsed.asin}` : finalUrl,
          parsed,
          MAX_AMAZON_CACHE_ENTRIES,
          AMAZON_CACHE_TTL_MS
        );
      }
      res.status(parsed.ok ? 200 : parsed.blocked ? 423 : 502).json({
        ...parsed,
        fetchedAt: new Date(parsed.fetchedAt).toISOString(),
      });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Impossibile completare la verifica su Amazon.';
      res.status(502).json({ ok: false, error: message });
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
    console.log(`FeedMiao server running on http://0.0.0.0:${PORT}`);
  });
}

// Permit importing the pure extractors for regression tests without opening a listening socket.
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) startServer();
