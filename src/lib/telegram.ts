import { assertNetworkOnline } from './networkAvailability';
import { RequestBackoff, RequestFailure, annotateRetry } from './requestBackoff';
import { diagnosticFetch } from './diagnosticCounters';
import {SharedRequests} from './resourceBudget';
import { isSafeHttpUrl, type Article } from '../types/feed';
import { API_BASE_URL, apiUrl } from './api';
import { hasNativeAndroidFetcher, nativeFetchText } from './clientRss';
import { normalizeTagLabel } from './notifications';

export interface TelegramChannel {
  id: string; // Always `tg_${username}`
  username: string; // Lowercase handle without '@'
  name: string;
  description: string;
  avatarUrl: string;
  channelUrl: string;
  category: string;
  tags: string[];
  enabled: boolean;
  showInFeed: boolean;
  addedAt: string;
}

export interface TelegramChannelFetchResult {
  username: string;
  title: string;
  description: string;
  avatarUrl: string;
  channelUrl: string;
  articles: Article[];
  fetchedAt: string;
}

export interface TelegramChannelStatus {
  channelId: string;
  ok: boolean;
  count: number;
  error?: string;
  fetchedAt?: string;
  retryAt?: string;
}

export interface TelegramImportCandidate {
  username: string;
  name: string;
  source: 'json' | 'html' | 'text' | 'folder';
}

export interface TelegramImportParseResult {
  candidates: TelegramImportCandidate[];
  privateSkippedCount: number;
  sourceKind: 'json' | 'html' | 'text' | 'folder' | 'empty';
}

const LS_TELEGRAM_CHANNELS_KEY = 'feedmiao_telegram_channels_v1';
const LS_TELEGRAM_POSTS_KEY = 'feedmiao_telegram_posts_v1';
export const MAX_TELEGRAM_CHANNELS = 25;
const MAX_CHANNELS = MAX_TELEGRAM_CHANNELS;
const MAX_IMPORT_CANDIDATES = 150;
const MAX_CHANNEL_TAGS = 20;
const MAX_CACHED_POSTS_PER_CHANNEL = 25;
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

export function isReservedTelegramHandle(handle: string): boolean {
  return RESERVED_TELEGRAM_HANDLES.has(handle.toLowerCase());
}

export function normalizeTelegramFolderUrl(raw: string): string | null {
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
    const segments = parsed.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean);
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

export function normalizeTelegramUsername(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 200) return null;
  let candidate = trimmed;

  if (/^(https?:\/\/)?(www\.)?(t\.me|telegram\.me|telegram\.dog)\//i.test(candidate)) {
    const withProto = /^https?:\/\//i.test(candidate)
      ? candidate
      : `https://${candidate}`;
    try {
      const parsed = new URL(withProto);
      const segments = parsed.pathname
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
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

export function isTelegramPostUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return host === 't.me' || host === 'telegram.me' || host === 'telegram.dog';
  } catch {
    return false;
  }
}

export function isTelegramFeedId(feedId: string | undefined): boolean {
  return Boolean(feedId && feedId.startsWith('tg_'));
}

function sanitizeChannel(raw: unknown): TelegramChannel | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<TelegramChannel>;
  const username =
    typeof rec.username === 'string'
      ? normalizeTelegramUsername(rec.username)
      : null;
  if (!username) return null;

  const tags = Array.isArray(rec.tags)
    ? Array.from(
        new Set(
          rec.tags
            .filter((t): t is string => typeof t === 'string')
            .map(normalizeTagLabel)
            .filter(Boolean)
        )
      ).slice(0, MAX_CHANNEL_TAGS)
    : [];

  return {
    id: `tg_${username}`,
    username,
    name:
      typeof rec.name === 'string' && rec.name.trim()
        ? rec.name.trim().slice(0, 120)
        : `@${username}`,
    description:
      typeof rec.description === 'string'
        ? rec.description.trim().slice(0, 300)
        : '',
    avatarUrl:
      typeof rec.avatarUrl === 'string' && isSafeHttpUrl(rec.avatarUrl)
        ? rec.avatarUrl.trim()
        : '',
    channelUrl: `https://t.me/${username}`,
    category:
      typeof rec.category === 'string' && rec.category.trim()
        ? rec.category.trim().slice(0, 40)
        : 'Telegram',
    tags,
    enabled: rec.enabled !== false,
    showInFeed: rec.showInFeed !== false,
    addedAt:
      typeof rec.addedAt === 'string' && rec.addedAt
        ? rec.addedAt
        : new Date().toISOString(),
  };
}

export function loadTelegramChannels(): TelegramChannel[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_TELEGRAM_CHANNELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: TelegramChannel[] = [];
    for (const item of parsed.slice(0, MAX_CHANNELS)) {
      const clean = sanitizeChannel(item);
      if (!clean || seen.has(clean.id)) continue;
      seen.add(clean.id);
      out.push(clean);
    }
    return out;
  } catch {
    return [];
  }
}

export function saveTelegramChannels(channels: TelegramChannel[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LS_TELEGRAM_CHANNELS_KEY,
      JSON.stringify(channels.slice(0, MAX_CHANNELS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTelegramPostsCache(): Record<string, Article[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LS_TELEGRAM_POSTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, Article[]> = {};
    for (const [channelId, list] of Object.entries(parsed as Record<string, unknown>)) {
      if (!isTelegramFeedId(channelId) || !Array.isArray(list)) continue;
      out[channelId] = list
        .filter(
          (item): item is Article =>
            Boolean(item) &&
            typeof item === 'object' &&
            typeof (item as Article).articleKey === 'string' &&
            typeof (item as Article).title === 'string' &&
            typeof (item as Article).link === 'string' &&
            isSafeHttpUrl((item as Article).link)
        )
        .slice(0, MAX_CACHED_POSTS_PER_CHANNEL);
    }
    return out;
  } catch {
    return {};
  }
}

export function saveTelegramPostsCache(postsByChannel: Record<string, Article[]>): void {
  if (typeof window === 'undefined') return;
  try {
    const compact: Record<string, Article[]> = {};
    for (const [channelId, list] of Object.entries(postsByChannel)) {
      if (!isTelegramFeedId(channelId) || !Array.isArray(list)) continue;
      compact[channelId] = list.slice(0, MAX_CACHED_POSTS_PER_CHANNEL).map((art) => ({
        ...art,
        excerpt: (art.excerpt || '').slice(0, 260),
        paragraphs: Array.isArray(art.paragraphs) ? art.paragraphs.slice(0, 12) : [],
      }));
    }
    window.localStorage.setItem(LS_TELEGRAM_POSTS_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota errors
  }
}

export function mergeImportedTelegramChannels(importedRaw: unknown[]): number {
  const existing = loadTelegramChannels();
  const byId = new Map<string, TelegramChannel>();
  for (const ch of existing) {
    byId.set(ch.id, ch);
  }
  let added = 0;
  for (const raw of importedRaw.slice(0, MAX_CHANNELS)) {
    const clean = sanitizeChannel(raw);
    if (!clean) continue;
    if (!byId.has(clean.id)) {
      byId.set(clean.id, clean);
      added++;
    }
  }
  saveTelegramChannels(Array.from(byId.values()).slice(0, MAX_CHANNELS));
  return added;
}

function extractCssBgUrl(styleAttr: string | null): string {
  if (!styleAttr) return '';
  const match = styleAttr.match(
    /background-image\s*:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/i
  );
  if (!match?.[1]) return '';
  const candidate = match[1].trim();
  return isSafeHttpUrl(candidate) ? candidate : '';
}

function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function parseTelegramHtmlInBrowser(
  html: string,
  username: string,
  category: string
): TelegramChannelFetchResult {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const channelUrl = `https://t.me/${username}`;

  const rawTitle = (
    doc.querySelector('.tgme_channel_info_header_title')?.textContent || ''
  )
    .replace(/\s+/g, ' ')
    .trim();
  const title = (rawTitle || `@${username}`).slice(0, 120);
  const description = (
    doc.querySelector('.tgme_channel_info_description')?.textContent || ''
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);

  const rawAvatar =
    doc.querySelector('.tgme_page_photo_image img')?.getAttribute('src') || '';
  const avatarUrl = isSafeHttpUrl(rawAvatar) ? rawAvatar : '';

  const hasHistory =
    doc.querySelectorAll('.tgme_channel_history, .tgme_widget_message_wrap')
      .length > 0;
  if (!rawTitle && !hasHistory) {
    throw new Error(
      'Canale Telegram non trovato oppure privato. Sono supportati solo i canali pubblici con anteprima web.'
    );
  }

  const articles: Article[] = [];
  const feedId = `tg_${username}`;

  doc.querySelectorAll('.tgme_widget_message_wrap').forEach((wrapEl) => {
    const msgEl = wrapEl.querySelector('.tgme_widget_message');
    if (!msgEl || msgEl.classList.contains('service_message')) return;

    const dataPost = (msgEl.getAttribute('data-post') || '').trim();
    const postMatch = dataPost.match(/^([A-Za-z0-9_]+)\/(\d+)$/);
    const postId = postMatch ? postMatch[2] : '';
    const postLink = postId ? `https://t.me/${username}/${postId}` : channelUrl;

    const textEl = msgEl.querySelector('.tgme_widget_message_text');
    let rawText = '';
    if (textEl) {
      const clone = textEl.cloneNode(true) as Element;
      clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      rawText = (clone.textContent || '').replace(/\r/g, '').trim();
    }

    const previewTitle = (
      msgEl.querySelector('.tgme_widget_message_link_preview .link_preview_title')
        ?.textContent || ''
    )
      .replace(/\s+/g, ' ')
      .trim();
    const previewDesc = (
      msgEl.querySelector(
        '.tgme_widget_message_link_preview .link_preview_description'
      )?.textContent || ''
    )
      .replace(/\s+/g, ' ')
      .trim();

    const combinedText = [
      rawText,
      !rawText ? previewTitle : '',
      !rawText ? previewDesc : '',
    ]
      .filter(Boolean)
      .join('\n\n')
      .trim();

    const photoUrl =
      extractCssBgUrl(
        msgEl
          .querySelector('.tgme_widget_message_photo_wrap')
          ?.getAttribute('style') || null
      ) ||
      extractCssBgUrl(
        msgEl
          .querySelector('.tgme_widget_message_video_thumb')
          ?.getAttribute('style') || null
      ) ||
      extractCssBgUrl(
        msgEl.querySelector('.link_preview_image')?.getAttribute('style') || null
      ) ||
      extractCssBgUrl(
        msgEl
          .querySelector('.link_preview_right_image')
          ?.getAttribute('style') || null
      );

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

    const datetimeAttr =
      msgEl
        .querySelector('.tgme_widget_message_date time[datetime]')
        ?.getAttribute('datetime') || '';
    const parsedDate = datetimeAttr ? new Date(datetimeAttr) : null;
    const publishedAt =
      parsedDate && !Number.isNaN(parsedDate.getTime())
        ? parsedDate.toISOString()
        : '';

    const wordCount = excerptSource.split(/\s+/).filter(Boolean).length;
    const readMinutes = Math.max(1, Math.round(wordCount / 180));
    const articleKey = `tg_${username}_${postId || simpleHash(postTitle + publishedAt)}`;

    articles.push({
      id: articleKey,
      articleKey,
      feedId,
      title: postTitle,
      link: postLink,
      sourceName: title,
      sourceUrl: channelUrl,
      faviconUrl: avatarUrl,
      category: (category || 'Telegram').trim().slice(0, 40) || 'Telegram',
      author: `@${username}`,
      publishedAt,
      excerpt,
      paragraphs,
      imageUrl: photoUrl,
      readMinutes,
    });
  });

  articles.sort((a, b) => {
    const tA = a.publishedAt ? Date.parse(a.publishedAt) || 0 : 0;
    const tB = b.publishedAt ? Date.parse(b.publishedAt) || 0 : 0;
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
    fetchedAt: new Date().toISOString(),
  };
}

const channelRequests=new SharedRequests<TelegramChannelFetchResult>(3, true, true);
const channelBackoff=new RequestBackoff();
export function fetchTelegramChannel(rawChannel:string,options?:{forceRefresh?:boolean;category?:string;signal?:AbortSignal}):Promise<TelegramChannelFetchResult>{
  const username=normalizeTelegramUsername(rawChannel);
  if(!username)return Promise.reject(new Error('Inserisci un nome canale o link Telegram pubblico valido.'));
  const category=options?.category||'Telegram';
  const key=username.toLowerCase();
  return channelRequests.run(JSON.stringify([key,category]),async signal=>{
    assertNetworkOnline();
    channelBackoff.assertReady(key);
    try {
      const result=await fetchTelegramChannelUnshared(username,{...options,signal});
      channelBackoff.success(key);
      return result;
    } catch(error) {
      // If the native or server transport already supplied a deadline, preserve it.
      if(error instanceof Error && 'retryAt' in error) throw error;
      throw annotateRetry(error,channelBackoff.failure(key,error));
    }
  },options?.signal);
}
async function fetchTelegramChannelUnshared(username:string,options?:{forceRefresh?:boolean;category?:string;signal?:AbortSignal}):Promise<TelegramChannelFetchResult>{
  const category = options?.category || 'Telegram';

  // Standalone Android APK: fetch directly on-device via native bridge
  if (hasNativeAndroidFetcher() && !API_BASE_URL) {
    const { text } = await nativeFetchText(
      `https://t.me/s/${username}`,
      'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', options?.signal
    );
    return parseTelegramHtmlInBrowser(text, username, category);
  }

  let res: Response;
  try {
    res = await diagnosticFetch(apiUrl('/api/telegram/channel'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: options?.signal,
      body: JSON.stringify({
        channel: username,
        forceRefresh: options?.forceRefresh === true,
        category,
      }),
    });
  } catch (err) {
    if (options?.signal?.aborted) throw err;
    throw new Error('Impossibile contattare il servizio per leggere il canale Telegram.');
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok&&!contentType.includes('application/json')) throw new RequestFailure('HTTP '+res.status,res.status,res.headers.get('Retry-After')||undefined);
  if (!contentType.includes('application/json')) {
    if (hasNativeAndroidFetcher()) {
      const { text } = await nativeFetchText(
        `https://t.me/s/${username}`,
        'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', options?.signal
      );
      return parseTelegramHtmlInBrowser(text, username, category);
    }
    throw new Error('Il server non risponde correttamente per i canali Telegram.');
  }

  const data = (await res.json()) as Partial<TelegramChannelFetchResult> & {
    error?: string;
    httpStatus?: number;
    retryAt?: string;
  };
  if (!res.ok) {
    const upstream = typeof data.httpStatus==='number' && data.httpStatus>=400 && data.httpStatus<=599 ? data.httpStatus : res.status;
    const failure=new RequestFailure(data.error || 'HTTP '+upstream,upstream,res.headers.get('Retry-After')||undefined);
    // Keep service-level Retry-After even if upstream was rate limited.
    throw failure;
  }
  if(!Array.isArray(data.articles)||typeof data.fetchedAt!=='string'||!Number.isFinite(Date.parse(data.fetchedAt)))throw new Error('Risposta JSON Telegram non valida.');

  return {
    username: data.username || username,
    title: data.title || `@${username}`,
    description: data.description || '',
    avatarUrl: data.avatarUrl || '',
    channelUrl: data.channelUrl || `https://t.me/${username}`,
    articles: Array.isArray(data.articles) ? data.articles : [],
    fetchedAt: data.fetchedAt || new Date().toISOString(),
  };
}

function cleanCandidateName(rawName: string | null | undefined, username: string): string {
  const cleaned = (rawName || '')
    .replace(/\s+/g, ' ')
    .replace(/^@+/, '')
    .trim()
    .slice(0, 120);
  if (
    !cleaned ||
    cleaned.toLowerCase() === username.toLowerCase() ||
    /^https?:\/\//i.test(cleaned) ||
    /^(t\.me|telegram\.me|telegram\.dog)\//i.test(cleaned)
  ) {
    return `@${username}`;
  }
  return cleaned;
}

function upsertCandidate(
  map: Map<string, TelegramImportCandidate>,
  rawHandle: string | null | undefined,
  rawName: string | null | undefined,
  source: TelegramImportCandidate['source']
): boolean {
  if (!rawHandle) return false;
  const username = normalizeTelegramUsername(rawHandle);
  if (!username || isReservedTelegramHandle(username)) return false;
  const displayName = cleanCandidateName(rawName, username);
  const existing = map.get(username);
  if (existing) {
    if (existing.name === `@${username}` && displayName !== `@${username}`) {
      existing.name = displayName;
    }
    return false;
  }
  if (map.size >= MAX_IMPORT_CANDIDATES) return false;
  map.set(username, { username, name: displayName, source });
  return true;
}

function extractTelegramLinksFromText(
  text: string,
  map: Map<string, TelegramImportCandidate>,
  source: TelegramImportCandidate['source']
): void {
  const urlRe =
    /(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)\/(?:s\/)?([A-Za-z][A-Za-z0-9_]{3,31})(?=[/?#\s,;)\]"'<>]|$)/gi;
  let match: RegExpExecArray | null;
  while ((match = urlRe.exec(text)) !== null) {
    upsertCandidate(map, match[1], undefined, source);
    if (map.size >= MAX_IMPORT_CANDIDATES) return;
  }

  const mentionRe =
    /(?:^|[\s,;()\[\]"'<>])@([A-Za-z][A-Za-z0-9_]{3,31})(?=$|[\s,.;:!?)(\[\]"'<>])/g;
  while ((match = mentionRe.exec(text)) !== null) {
    upsertCandidate(map, match[1], undefined, source);
    if (map.size >= MAX_IMPORT_CANDIDATES) return;
  }
}

function parseTelegramJsonExport(rawText: string): TelegramImportParseResult {
  const parsed = JSON.parse(rawText) as unknown;
  const map = new Map<string, TelegramImportCandidate>();
  let privateSkippedCount = 0;

  const inspectList = (list: unknown[]) => {
    for (const item of list) {
      if (typeof item === 'string') {
        const direct = normalizeTelegramUsername(item);
        if (direct && !isReservedTelegramHandle(direct)) {
          upsertCandidate(map, direct, undefined, 'json');
        } else {
          extractTelegramLinksFromText(item, map, 'json');
        }
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const typeStr = typeof rec.type === 'string' ? rec.type.toLowerCase() : '';
      const isChannelLike =
        !typeStr ||
        typeStr.includes('channel') ||
        typeStr.includes('supergroup');
      if (!isChannelLike) continue;

      const rawName =
        typeof rec.name === 'string'
          ? rec.name
          : typeof rec.title === 'string'
            ? rec.title
            : '';

      const rawUsername =
        typeof rec.username === 'string'
          ? rec.username
          : typeof rec.handle === 'string'
            ? rec.handle
            : typeof rec.link === 'string'
              ? rec.link
              : '';

      let matched = false;
      if (rawUsername) {
        const normalized = normalizeTelegramUsername(rawUsername);
        if (normalized && !isReservedTelegramHandle(normalized)) {
          upsertCandidate(map, normalized, rawName, 'json');
          matched = true;
        }
      }

      if (!matched) {
        const extraText = [
          typeof rec.about === 'string' ? rec.about : '',
          typeof rec.description === 'string' ? rec.description : '',
        ]
          .filter(Boolean)
          .join(' ');
        if (extraText) {
          const linkMatch = extraText.match(
            /(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)\/(?:s\/)?([A-Za-z][A-Za-z0-9_]{3,31})/i
          );
          if (linkMatch?.[1] && !isReservedTelegramHandle(linkMatch[1])) {
            upsertCandidate(map, linkMatch[1], rawName, 'json');
            matched = true;
          }
        }
      }

      if (!matched && typeStr.includes('channel')) {
        privateSkippedCount += 1;
      }
    }
  };

  if (Array.isArray(parsed)) {
    inspectList(parsed);
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const chatsObj =
      obj.chats && typeof obj.chats === 'object'
        ? (obj.chats as Record<string, unknown>)
        : null;
    if (chatsObj && Array.isArray(chatsObj.list)) {
      inspectList(chatsObj.list);
    } else if (Array.isArray(obj.list)) {
      inspectList(obj.list);
    } else if (Array.isArray(obj.channels)) {
      inspectList(obj.channels);
    }
  }

  return {
    candidates: Array.from(map.values()),
    privateSkippedCount,
    sourceKind: 'json',
  };
}

function parseTelegramHtmlLinks(
  html: string,
  source: TelegramImportCandidate['source']
): TelegramImportParseResult {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const map = new Map<string, TelegramImportCandidate>();
  const privateIds = new Set<string>();

  doc.querySelectorAll('a[href]').forEach((anchor) => {
    const href = (anchor.getAttribute('href') || '').trim();
    if (!href) return;

    const privateMatch = href.match(
      /^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)\/c\/(\d+)/i
    );
    if (privateMatch?.[1]) {
      privateIds.add(privateMatch[1]);
      return;
    }

    if (/^(?:https?:\/\/)?(?:www\.)?(?:t\.me|telegram\.me|telegram\.dog)\//i.test(href)) {
      const normalized = normalizeTelegramUsername(href);
      if (normalized && !isReservedTelegramHandle(normalized)) {
        const text = (anchor.textContent || '').trim();
        upsertCandidate(map, normalized, text, source);
      }
    }
  });

  if (source === 'html') {
    const visibleText = doc.body?.textContent || '';
    if (visibleText) {
      extractTelegramLinksFromText(visibleText, map, source);
    }
  }

  return {
    candidates: Array.from(map.values()),
    privateSkippedCount: privateIds.size,
    sourceKind: source,
  };
}

export function parseTelegramImportText(rawText: string): TelegramImportParseResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { candidates: [], privateSkippedCount: 0, sourceKind: 'empty' };
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return parseTelegramJsonExport(trimmed);
    } catch {
      // Fall through to HTML/text parsing if not valid JSON
    }
  }

  if (
    /<!doctype\s+html/i.test(trimmed) ||
    /<html[\s>]/i.test(trimmed) ||
    /<a\s+[^>]*href=/i.test(trimmed)
  ) {
    return parseTelegramHtmlLinks(trimmed, 'html');
  }

  const map = new Map<string, TelegramImportCandidate>();
  extractTelegramLinksFromText(trimmed, map, 'text');
  return {
    candidates: Array.from(map.values()),
    privateSkippedCount: 0,
    sourceKind: 'text',
  };
}

function parseTelegramFolderHtmlInBrowser(html: string): TelegramImportParseResult {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const map = new Map<string, TelegramImportCandidate>();

  const scopedLinks = doc.querySelectorAll(
    '.tgme_page_chat_list a[href], .tgme_chat_item a[href], .tgme_page_widget a[href], .tgme_page_extra a[href], a[href^="https://t.me/"], a[href^="http://t.me/"], a[href^="https://telegram.me/"]'
  );
  scopedLinks.forEach((anchor) => {
    const href = (anchor.getAttribute('href') || '').trim();
    if (!href) return;
    if (/\/addlist\//i.test(href) || /\/c\/\d+/i.test(href)) return;
    const normalized = normalizeTelegramUsername(href);
    if (!normalized || isReservedTelegramHandle(normalized)) return;

    const itemContainer = anchor.closest('.tgme_chat_item, li, div');
    const titleEl = itemContainer?.querySelector(
      '.tgme_chat_item_title, .tgme_page_title'
    );
    const label = (titleEl?.textContent || anchor.textContent || '').trim();
    upsertCandidate(map, normalized, label, 'folder');
  });

  return {
    candidates: Array.from(map.values()),
    privateSkippedCount: 0,
    sourceKind: 'folder',
  };
}

export async function fetchTelegramFolderChannels(
  rawFolderUrl: string,
  options?: { signal?: AbortSignal }
): Promise<TelegramImportParseResult> {
  const folderUrl = normalizeTelegramFolderUrl(rawFolderUrl);
  if (!folderUrl) {
    throw new Error(
      'Inserisci un link di cartella Telegram valido (es. https://t.me/addlist/...).'
    );
  }

  // Standalone Android APK: fetch directly on-device via native bridge
  if (hasNativeAndroidFetcher() && !API_BASE_URL) {
    const { text } = await nativeFetchText(
      folderUrl,
      'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'
    );
    const parsed = parseTelegramFolderHtmlInBrowser(text);
    if (parsed.candidates.length === 0) {
      throw new Error(
        'Telegram non mostra l’elenco pubblico dei canali di questa cartella sul web. Usa l’esportazione da Telegram Desktop oppure incolla i link/@nomecanale nella scheda Elenco.'
      );
    }
    return parsed;
  }

  let res: Response;
  try {
    res = await diagnosticFetch(apiUrl('/api/telegram/import-folder'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: options?.signal,
      body: JSON.stringify({ url: folderUrl }),
    });
  } catch (err) {
    if (options?.signal?.aborted) throw err;
    throw new Error('Impossibile contattare il servizio per leggere la cartella Telegram.');
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    if (hasNativeAndroidFetcher()) {
      const { text } = await nativeFetchText(
        folderUrl,
        'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'
      );
      const parsed = parseTelegramFolderHtmlInBrowser(text);
      if (parsed.candidates.length === 0) {
        throw new Error(
          'Telegram non mostra l’elenco pubblico dei canali di questa cartella sul web. Usa l’esportazione da Telegram Desktop oppure incolla i link/@nomecanale nella scheda Elenco.'
        );
      }
      return parsed;
    }
    throw new Error('Il server non risponde correttamente per le cartelle Telegram.');
  }

  const data = (await res.json()) as {
    channels?: Array<{ username?: string; name?: string }>;
    privateSkippedCount?: number;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(
      data.error ||
        'Impossibile leggere i canali da questa cartella Telegram.'
    );
  }

  const map = new Map<string, TelegramImportCandidate>();
  for (const item of Array.isArray(data.channels) ? data.channels : []) {
    upsertCandidate(map, item.username, item.name, 'folder');
  }

  return {
    candidates: Array.from(map.values()),
    privateSkippedCount:
      typeof data.privateSkippedCount === 'number' && data.privateSkippedCount > 0
        ? data.privateSkippedCount
        : 0,
    sourceKind: 'folder',
  };
}
