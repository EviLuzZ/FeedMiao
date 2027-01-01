import {canUseArticle,restrictArticle} from './editorialRegistry.ts';
import { isSafeHttpUrl, type Article } from '../types/feed.ts';

export const DIGEST_OPEN_EVENT = 'feedmiao-digest-open';
export const MAX_DIGEST_PAYLOAD_LENGTH = 100_000;

export interface DigestItem {
  articleKey: string;
  feedId: string;
  title: string;
  link: string;
  sourceName: string;
  category: string;
  publishedAt: string;
  excerpt: string;
}

export interface DigestSnapshot {
  createdAt: number;
  scheduled: boolean;
  items: DigestItem[];
  summary?: string;
}

const clean = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

function sanitizeItem(raw: unknown): DigestItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const title = clean(item.title, 300);
  const link = typeof item.link === 'string' ? item.link.trim() : '';
  if (!title || !link || link.length > 4096 || !isSafeHttpUrl(link)) return null;
  const publishedAt = clean(item.publishedAt, 64);
  return {
    articleKey: clean(item.articleKey, 200) || 'digest:' + link,
    feedId: clean(item.feedId, 120) || 'digest',
    title, link,
    sourceName: clean(item.sourceName, 120) || 'FeedMiao',
    category: clean(item.category, 60) || 'Generale',
    publishedAt: Number.isFinite(Date.parse(publishedAt)) ? publishedAt : '',
    excerpt: canUseArticle(link,'excerpts')&&canUseArticle(link,'archive')?clean(item.excerpt,500):'',
  };
}

export function sanitizeDigestSnapshot(raw: unknown): DigestSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt) ||
      value.createdAt <= 0 || value.createdAt > 8.64e15 || typeof value.scheduled !== 'boolean' || !Array.isArray(value.items)) return null;
  const seen = new Set<string>();
  const items: DigestItem[] = [];
  for (const rawItem of value.items.slice(0, 10)) {
    const item = sanitizeItem(rawItem);
    if (!item || seen.has(item.link)) continue;
    seen.add(item.link);
    items.push(item);
  }
  const summary = items.length&&items.every(item=>canUseArticle(item.link,'excerpts')&&canUseArticle(item.link,'archive'))?clean(value.summary,400):'';
  if (!items.length && !summary) return null;
  return { createdAt: value.createdAt, scheduled: value.scheduled, items, ...(summary ? { summary } : {}) };
}

export function parseDigestSnapshot(raw: string): DigestSnapshot | null {
  if (!raw || raw.length > MAX_DIGEST_PAYLOAD_LENGTH) return null;
  try { return sanitizeDigestSnapshot(JSON.parse(raw)); }
  catch { return null; }
}

export function buildDigestSnapshot(
  articles: readonly Article[], maxItems: number, scheduled: boolean, now = Date.now()
): DigestSnapshot | null {
  const count = Number.isFinite(maxItems) ? Math.max(1, Math.min(10, Math.floor(maxItems))) : 5;
  // Filter invalid / duplicate links before limiting the list shown in the notification.
  const items: DigestItem[] = [];
  const seen = new Set<string>();
  for (const article of articles) {
    const item = sanitizeItem(article);
    if (!item || seen.has(item.link)) continue;
    seen.add(item.link);
    items.push(item);
    if (items.length >= count) break;
  }
  return sanitizeDigestSnapshot({ createdAt: now, scheduled, items });
}

/** Read the explicit click payload once. Native retains it until the WebView is ready. */
export function consumePendingNativeDigest(): DigestSnapshot | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { SfogliaNative?: { consumePendingDigest?: () => string } }).SfogliaNative;
  try {
    return typeof bridge?.consumePendingDigest === 'function' ? parseDigestSnapshot(bridge.consumePendingDigest()) : null;
  } catch { return null; }
}

export function resolveDigestArticle(item: DigestItem, current: readonly Article[]): Article {
  const found = current.find(a => a.articleKey === item.articleKey && a.link === item.link) ??
    current.find(a => a.link === item.link);
  if (found) return restrictArticle(found);
  // The job may have fetched this article while the app was closed. Open it even
  // if it is not present in the in-memory feed yet; preserve the original key.
  return {
    id: 'digest:' + item.articleKey,
    articleKey: item.articleKey,
    feedId: item.feedId,
    title: item.title,
    link: item.link,
    sourceName: item.sourceName,
    sourceUrl: item.link,
    faviconUrl: '',
    category: item.category,
    author: '',
    publishedAt: item.publishedAt,
    excerpt: item.excerpt,
    paragraphs: [],
    imageUrl: '',
    readMinutes: 1,
  };
}

export const DIGEST_SAVED_EVENT = 'feedmiao-digest-saved';
const LAST_DIGEST_KEY = 'feedmiao_last_digest_v1';

/** Local, bounded snapshot of the latest successfully sent digest. Native may have sent it while closed. */
export function loadLatestDigest(): DigestSnapshot | null {
  if (typeof window === 'undefined') return null;
  let local: DigestSnapshot | null = null;
  let native: DigestSnapshot | null = null;
  try { local = parseDigestSnapshot(window.localStorage.getItem(LAST_DIGEST_KEY) ?? ''); } catch { /* unavailable */ }
  try {
    const bridge = (window as unknown as { SfogliaNative?: { readLatestDigest?: () => string } }).SfogliaNative;
    if (bridge?.readLatestDigest) native = parseDigestSnapshot(bridge.readLatestDigest());
  } catch { /* unavailable */ }
  return !local || (native && native.createdAt >= local.createdAt) ? native : local;
}

export function rememberLatestDigest(snapshot: DigestSnapshot): void {
  if (typeof window === 'undefined') return;
  const valid = sanitizeDigestSnapshot(snapshot);
  if (!valid) return;
  const current = loadLatestDigest();
  if (current && current.createdAt > valid.createdAt) return;
  try { window.localStorage.setItem(LAST_DIGEST_KEY, JSON.stringify(valid)); } catch { /* unavailable */ }
  try { window.dispatchEvent?.(new CustomEvent(DIGEST_SAVED_EVENT, { detail: valid })); } catch { /* unavailable */ }
}
