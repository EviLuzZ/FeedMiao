import { buildDigestSnapshot, DIGEST_OPEN_EVENT, rememberLatestDigest } from './digestNotification.ts';
import { APP_NAME } from './appInfo.ts';
import { isSafeHttpUrl, type Article, type FeedSource } from '../types/feed.ts';

// ---------------------------------------------------------------------------
// 1. Read / Unread tracking
// ---------------------------------------------------------------------------
const LS_READ_KEYS = 'feedmiao_read_article_keys_v1';
const MAX_READ_KEYS = 2000;

export function loadReadArticleKeys(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_READ_KEYS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
      .slice(-MAX_READ_KEYS);
  } catch {
    return [];
  }
}

export function saveReadArticleKeys(keys: readonly string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LS_READ_KEYS,
      JSON.stringify(keys.slice(-MAX_READ_KEYS))
    );
  } catch {
    // Ignore storage quota error
  }
}

// ---------------------------------------------------------------------------
// 2. Keyword mute / exclusion filters
// ---------------------------------------------------------------------------
const LS_MUTED_KEYWORDS = 'feedmiao_muted_keywords_v1';
const MAX_MUTED_KEYWORDS = 60;

export function normalizeFilterKeyword(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 48);
}

function normalizeTextForCompare(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function loadMutedKeywords(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_MUTED_KEYWORDS);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const clean = normalizeFilterKeyword(item);
      if (!clean) continue;
      const key = normalizeTextForCompare(clean);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
      if (out.length >= MAX_MUTED_KEYWORDS) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function saveMutedKeywords(keywords: readonly string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LS_MUTED_KEYWORDS,
      JSON.stringify(keywords.slice(0, MAX_MUTED_KEYWORDS))
    );
  } catch {
    // Ignore storage error
  }
}

export function articleMatchesMutedKeyword(
  article: Pick<Article, 'title' | 'excerpt' | 'category' | 'sourceName'>,
  keywords: readonly string[]
): boolean {
  if (keywords.length === 0) return false;
  const haystack = normalizeTextForCompare(
    `${article.title} ${article.excerpt} ${article.sourceName}`
  );
  if (!haystack) return false;
  for (const kw of keywords) {
    const norm = normalizeTextForCompare(kw);
    if (!norm) continue;
    if (norm.length <= 3) {
      const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(norm)}(?:$|[^a-z0-9])`, 'i');
      if (re.test(haystack)) return true;
    } else if (haystack.includes(norm)) {
      return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// 3. Duplicate story grouping (clustering similar titles across sources)
// ---------------------------------------------------------------------------
const LS_GROUP_DUPLICATES = 'feedmiao_group_duplicates_v1';

export function loadGroupDuplicates(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(LS_GROUP_DUPLICATES);
    if (raw === null) return true;
    return raw === '1' || raw === 'true';
  } catch {
    return true;
  }
}

export function saveGroupDuplicates(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_GROUP_DUPLICATES, enabled ? '1' : '0');
  } catch {
    // Ignore storage error
  }
}

const TITLE_STOPWORDS = new Set([
  'il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'uno', 'una', 'di', 'del', 'dello',
  'della', 'dei', 'degli', 'delle', 'a', 'al', 'allo', 'alla', 'ai', 'agli',
  'alle', 'da', 'dal', 'dallo', 'dalla', 'dai', 'dagli', 'dalle', 'in', 'nel',
  'nello', 'nella', 'nei', 'negli', 'nelle', 'su', 'sul', 'sullo', 'sulla',
  'sui', 'sugli', 'sulle', 'per', 'con', 'tra', 'fra', 'che', 'chi', 'cui',
  'non', 'piu', 'più', 'meno', 'come', 'dove', 'quando', 'cosa', 'sono', 'sia',
  'ed', 'e', 'o', 'ma', 'se', 'si', 'ci', 'vi', 'ne', 'ha', 'hanno', 'era',
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'were',
  'its', 'into', 'over', 'after', 'about', 'new', 'how', 'why', 'what', 'who',
  'ecco', 'ora', 'oggi', 'ieri', 'domani', 'nuovo', 'nuova', 'nuovi', 'nuove',
  'dopo', 'prima', 'senza', 'anche', 'solo', 'tutto', 'tutti', 'tutta', 'tutte',
  'video', 'foto', 'diretta', 'live',
]);

function extractTitleTokens(title: string): Set<string> {
  const cleaned = normalizeTextForCompare(title).replace(/[^a-z0-9\s]/g, ' ');
  const tokens = cleaned
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !TITLE_STOPWORDS.has(tok));
  return new Set(tokens);
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size < 3 || b.size < 3) return 0;
  let intersection = 0;
  const smaller = a.size <= b.size ? a : b;
  const larger = a.size <= b.size ? b : a;
  for (const tok of smaller) {
    if (larger.has(tok)) intersection += 1;
  }
  if (intersection < 3) return 0;
  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

export interface ArticleCluster {
  primary: Article;
  related: Article[];
}

export function clusterSimilarArticles(
  articles: readonly Article[]
): ArticleCluster[] {
  const clusters: Array<{
    primary: Article;
    tokens: Set<string>;
    sources: Set<string>;
    related: Article[];
  }> = [];

  for (const art of articles) {
    const tokens = extractTitleTokens(art.title);
    const sourceKey = (art.sourceName || art.feedId || '').toLowerCase();
    let matchedCluster: (typeof clusters)[number] | null = null;

    if (tokens.size >= 3) {
      // Compare only against recent cluster heads for fast performance on mobile
      const startIdx = Math.max(0, clusters.length - 80);
      for (let i = startIdx; i < clusters.length; i += 1) {
        const candidate = clusters[i];
        // Don't collapse two distinct articles from the exact same source
        if (sourceKey && candidate.sources.has(sourceKey)) continue;
        const sim = jaccardSimilarity(tokens, candidate.tokens);
        if (sim >= 0.48) {
          matchedCluster = candidate;
          break;
        }
      }
    }

    if (matchedCluster) {
      matchedCluster.related.push(art);
      if (sourceKey) matchedCluster.sources.add(sourceKey);
    } else {
      clusters.push({
        primary: art,
        tokens,
        sources: new Set(sourceKey ? [sourceKey] : []),
        related: [],
      });
    }
  }

  return clusters.map(({ primary, related }) => ({ primary, related }));
}

// ---------------------------------------------------------------------------
// 4. Daily Digest settings & notification dispatcher
// ---------------------------------------------------------------------------
const LS_DIGEST_SETTINGS = 'feedmiao_digest_settings_v1';

export interface DigestSettings {
  enabled: boolean;
  hour: number;
  minute: number;
  maxItems: 3 | 5 | 8 | 10;
  lastSentDate: string; // YYYY-MM-DD local
}

export const DEFAULT_DIGEST_SETTINGS: DigestSettings = {
  enabled: false,
  hour: 8,
  minute: 30,
  maxItems: 5,
  lastSentDate: '',
};

const DIGEST_WINDOW_MS = 24 * 60 * 60 * 1000;

export function selectDailyDigestArticles(
  articles: readonly Article[],
  readKeySet: ReadonlySet<string>,
  mutedKeywords: readonly string[],
  maxItems: number,
  nowMs: number = Date.now()
): Article[] {
  const cutoffMs = nowMs - DIGEST_WINDOW_MS;
  const maxAllowedMs = nowMs + 2 * 60 * 60 * 1000; // Allow minor clock skew
  const candidates: Article[] = [];

  for (const art of articles) {
    if (readKeySet.has(art.articleKey)) continue;
    if (articleMatchesMutedKeyword(art, mutedKeywords)) continue;
    const pubMs = art.publishedAt ? Date.parse(art.publishedAt) : NaN;
    if (!Number.isFinite(pubMs)) continue;
    if (pubMs < cutoffMs || pubMs > maxAllowedMs) continue;
    candidates.push(art);
  }

  candidates.sort((a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0));
  return candidates.slice(0, Math.max(1, maxItems));
}

export function loadDigestSettings(): DigestSettings {
  if (typeof window === 'undefined') return DEFAULT_DIGEST_SETTINGS;
  try {
    const raw = window.localStorage.getItem(LS_DIGEST_SETTINGS);
    if (!raw) return DEFAULT_DIGEST_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<DigestSettings>;
    const hour =
      typeof parsed.hour === 'number' && Number.isFinite(parsed.hour)
        ? Math.max(0, Math.min(23, Math.round(parsed.hour)))
        : 8;
    const minute =
      typeof parsed.minute === 'number' && Number.isFinite(parsed.minute)
        ? Math.max(0, Math.min(59, Math.round(parsed.minute)))
        : 30;
    const maxItems: 3 | 5 | 8 | 10 =
      parsed.maxItems === 3 ||
      parsed.maxItems === 8 ||
      parsed.maxItems === 10
        ? parsed.maxItems
        : 5;
    return {
      enabled: parsed.enabled === true,
      hour,
      minute,
      maxItems,
      lastSentDate:
        typeof parsed.lastSentDate === 'string' ? parsed.lastSentDate.slice(0, 10) : '',
    };
  } catch {
    return DEFAULT_DIGEST_SETTINGS;
  }
}

export function saveDigestSettings(settings: DigestSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_DIGEST_SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore storage error
  }
}

export function getLocalDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDigestTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function shouldTriggerDailyDigest(
  settings: DigestSettings,
  now: Date = new Date()
): boolean {
  if (!settings.enabled) return false;
  const today = getLocalDateKey(now);
  if (settings.lastSentDate === today) return false;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const targetMinutes = settings.hour * 60 + settings.minute;
  return nowMinutes >= targetMinutes;
}

export function dispatchDailyDigestNotification(
  articles: readonly Article[],
  maxItems: number,
  scheduled = false
): boolean {
  if (typeof window === 'undefined' || articles.length === 0) return false;
  const snapshot = buildDigestSnapshot(articles, maxItems, scheduled);
  if (!snapshot) return false;
  const selected = snapshot.items;
  const title = `${scheduled ? 'Riepilogo del giorno' : 'Anteprima riepilogo'} · ${selected.length} ${
    selected.length === 1 ? 'notizia' : 'notizie'
  }`;
  const body = selected
    .slice(0, 3)
    .map((a) => `• ${a.title.slice(0, 75)}`)
    .join(' ');
  const extraCount = selected.length - 3;
  const finalBody = extraCount > 0 ? `${body} (+${extraCount} altre)` : body;

  const win = window as unknown as {
    SfogliaNative?: {
      showDigestNotification?: (title: string, body: string, snapshot: string, scheduled: boolean) => boolean;
      showScheduledDigest?: (title: string, body: string) => boolean;
      showTagNotificationWithUrl?: (
        id: number,
        t: string,
        b: string,
        tag: string,
        url: string,
        promo: boolean
      ) => boolean;
      showTagNotification?: (id: number, t: string, b: string, tag: string) => boolean;
    };
  };

  if (typeof win.SfogliaNative?.showDigestNotification === 'function') {
    try {
      const sent = Boolean(win.SfogliaNative.showDigestNotification(title, finalBody, JSON.stringify(snapshot), scheduled));
      if (sent) rememberLatestDigest(snapshot);
      return sent;
    }
    catch { return false; }
  }
  if (scheduled && typeof win.SfogliaNative?.showScheduledDigest === 'function') {
    try {
      const sent = Boolean(win.SfogliaNative.showScheduledDigest(title, finalBody));
      if (sent) rememberLatestDigest(snapshot);
      return sent;
    }
    catch { return false; }
  }

  if (typeof win.SfogliaNative?.showTagNotificationWithUrl === 'function') {
    try {
      const sent = Boolean(
        win.SfogliaNative.showTagNotificationWithUrl(
          scheduled ? 8801 : 8802,
          title,
          finalBody,
          'Digest giornaliero',
          '',
          false
        )
      );
      if (sent) rememberLatestDigest(snapshot);
      return sent;
    } catch {
      return false;
    }
  }
  if (typeof win.SfogliaNative?.showTagNotification === 'function') {
    try {
      const sent = Boolean(
        win.SfogliaNative.showTagNotification(scheduled ? 8801 : 8802, title, finalBody, 'Digest giornaliero')
      );
      if (sent) rememberLatestDigest(snapshot);
      return sent;
    } catch {
      return false;
    }
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const n = new Notification(title, {
        body: finalBody,
        icon: '/app-icon.png',
        tag: scheduled ? `feedmiao_digest_${getLocalDateKey()}` : 'feedmiao_digest_preview',
      });
      n.onclick = () => {
        window.focus();
        window.dispatchEvent(new CustomEvent(DIGEST_OPEN_EVENT, { detail: snapshot }));
        n.close();
      };
      rememberLatestDigest(snapshot);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// 5. OPML Export (compatible with Feedly, Inoreader, NetNewsWire, Reeder)
// ---------------------------------------------------------------------------
function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&apos;');
}

export function generateOpmlXml(feeds: readonly FeedSource[]): string {
  const byCategory = new Map<string, FeedSource[]>();
  for (const feed of feeds) {
    if (!isSafeHttpUrl(feed.url)) continue;
    const cat = (feed.category || 'Generale').trim() || 'Generale';
    const list = byCategory.get(cat) ?? [];
    list.push(feed);
    byCategory.set(cat, list);
  }

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    `    <title>${escapeXmlAttr(`${APP_NAME} — Elenco feed RSS`)}</title>`,
    `    <dateCreated>${new Date().toUTCString()}</dateCreated>`,
    '  </head>',
    '  <body>',
  ];

  for (const [category, items] of byCategory.entries()) {
    lines.push(
      `    <outline text="${escapeXmlAttr(category)}" title="${escapeXmlAttr(category)}">`
    );
    for (const feed of items) {
      const safeName = escapeXmlAttr(feed.name || feed.url);
      const safeXml = escapeXmlAttr(feed.url);
      const safeHtml = escapeXmlAttr(isSafeHttpUrl(feed.siteUrl) ? feed.siteUrl : feed.url);
      lines.push(
        `      <outline type="rss" text="${safeName}" title="${safeName}" xmlUrl="${safeXml}" htmlUrl="${safeHtml}" />`
      );
    }
    lines.push('    </outline>');
  }

  lines.push('  </body>', '</opml>');
  return lines.join('\n');
}

export function downloadOpmlFile(feeds: readonly FeedSource[]): {
  ok: boolean;
  message: string;
} {
  if (feeds.length === 0) {
    return {
      ok: false,
      message: 'Non hai ancora nessun sito RSS da esportare in OPML.',
    };
  }
  try {
    const xml = generateOpmlXml(feeds);
    const blob = new Blob([xml], { type: 'text/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const dateStamp = getLocalDateKey();
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `feedmiao-siti-${dateStamp}.opml`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return {
      ok: true,
      message: `Esportati ${feeds.length} ${
        feeds.length === 1 ? 'sito' : 'siti'
      } in formato OPML (compatibile con Feedly, Inoreader, NetNewsWire e Reeder).`,
    };
  } catch {
    return {
      ok: false,
      message: 'Impossibile generare il file OPML in questo momento.',
    };
  }
}

// ---------------------------------------------------------------------------
// 6. Smart source URL resolver (YouTube, Reddit, Podcast, generic RSS)
// ---------------------------------------------------------------------------
export type SmartSourceKind = 'youtube' | 'reddit' | 'podcast' | 'rss' | 'web';

export interface SmartSourceResolution {
  kind: SmartSourceKind;
  normalizedUrl: string;
  label: string;
  hint: string;
  suggestedCategory?: string;
}

export function resolveSmartFeedUrl(rawInput: string): SmartSourceResolution {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { kind: 'web', normalizedUrl: '', label: '', hint: '' };
  }

  // Shorthand Reddit: "r/italy" or "/r/italy"
  const shortReddit = trimmed.match(/^\/?r\/([a-zA-Z0-9_]{2,40})\/?$/);
  if (shortReddit) {
    const sub = shortReddit[1];
    return {
      kind: 'reddit',
      normalizedUrl: `https://www.reddit.com/r/${sub}/.rss`,
      label: `Reddit · r/${sub}`,
      hint: `Convertito automaticamente nel feed RSS pubblico di r/${sub}.`,
      suggestedCategory: 'Notizie',
    };
  }

  // Full Reddit URL
  const redditUrl = trimmed.match(/reddit\.com\/r\/([a-zA-Z0-9_]{2,40})/i);
  if (redditUrl && !/\.rss(\?|$)/i.test(trimmed)) {
    const sub = redditUrl[1];
    return {
      kind: 'reddit',
      normalizedUrl: `https://www.reddit.com/r/${sub}/.rss`,
      label: `Reddit · r/${sub}`,
      hint: `Trovato subreddit r/${sub}: userò il feed RSS ufficiale.`,
      suggestedCategory: 'Notizie',
    };
  }

  // YouTube channel ID URL
  const ytChannelId = trimmed.match(/youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{18,30})/i);
  if (ytChannelId) {
    return {
      kind: 'youtube',
      normalizedUrl: `https://www.youtube.com/feeds/videos.xml?channel_id=${ytChannelId[1]}`,
      label: 'Canale YouTube',
      hint: 'Convertito direttamente nel feed RSS video del canale YouTube.',
      suggestedCategory: 'Cultura',
    };
  }

  // YouTube playlist URL
  const ytPlaylist = trimmed.match(/youtube\.com\/playlist\?[^#]*list=([a-zA-Z0-9_-]{10,60})/i);
  if (ytPlaylist) {
    return {
      kind: 'youtube',
      normalizedUrl: `https://www.youtube.com/feeds/videos.xml?playlist_id=${ytPlaylist[1]}`,
      label: 'Playlist YouTube',
      hint: 'Convertita nel feed RSS della playlist YouTube.',
      suggestedCategory: 'Cultura',
    };
  }

  // YouTube handle / custom URL
  if (/youtube\.com\/(@[a-zA-Z0-9._-]+|c\/|user\/)/i.test(trimmed) || /^@[a-zA-Z0-9._-]{3,40}$/.test(trimmed)) {
    const normalized = trimmed.startsWith('@')
      ? `https://www.youtube.com/${trimmed}`
      : /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;
    return {
      kind: 'youtube',
      normalizedUrl: normalized,
      label: 'Canale YouTube',
      hint: 'Premi Cerca: FeedMiao rileva automaticamente il feed video del canale.',
      suggestedCategory: 'Cultura',
    };
  }

  // Podcast hints (Apple Podcasts / Anchor / Spreaker / Buzzsprout / generic RSS)
  if (/podcasts\.apple\.com|spreaker\.com|buzzsprout\.com|anchor\.fm|podcasters\.spotify\.com/i.test(trimmed)) {
    return {
      kind: 'podcast',
      normalizedUrl: /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
      label: 'Podcast',
      hint: 'Se il link non è già un feed XML, prova a cercare il link RSS ufficiale del podcast.',
      suggestedCategory: 'Cultura',
    };
  }

  if (/(\.rss|\.xml|\/feed\/?(\?|$))/i.test(trimmed)) {
    return {
      kind: 'rss',
      normalizedUrl: /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
      label: 'Feed RSS/Atom',
      hint: '',
    };
  }

  return {
    kind: 'web',
    normalizedUrl: trimmed,
    label: '',
    hint: '',
  };
}
