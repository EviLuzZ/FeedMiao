import type { AmazonProduct } from './amazon';
import type { Article, FeedFetchStatus, FeedSource } from '../types/feed';

export type DashboardSectionId = 'unread' | 'sources' | 'digest' | 'highlights' | 'continueReading' | 'shortcuts';
export type DashboardPlatform = 'rss' | 'telegram' | 'youtube' | 'amazon';
export type NewsPlatform = Exclude<DashboardPlatform, 'amazon'>;
export interface DashboardPreferences {
  visibleSections: Record<DashboardSectionId, boolean>;
  sectionOrder: DashboardSectionId[];
  visiblePlatforms: Record<DashboardPlatform, boolean>;
  platformOrder: DashboardPlatform[];
}
export const DEFAULT_DASHBOARD_ORDER: DashboardSectionId[] = ['unread', 'sources', 'digest', 'highlights', 'continueReading', 'shortcuts'];
export const DEFAULT_PLATFORM_ORDER: DashboardPlatform[] = ['rss', 'telegram', 'youtube', 'amazon'];
export const PLATFORM_LABELS: Record<DashboardPlatform, string> = { rss:'RSS', telegram:'Telegram', youtube:'YouTube', amazon:'Amazon' };
export const DASHBOARD_SECTION_META: Record<DashboardSectionId, { label: string; description: string }> = {
  unread: { label:'Notizie da leggere', description:'Accesso rapido al feed non letto' },
  sources: { label:'Le tue fonti', description:'Accessi rapidi RSS, Telegram, YouTube e Amazon' },
  digest: { label:'Il tuo digest', description:'Ultimo riepilogo ricevuto' },
  highlights: { label:'In evidenza', description:'Fino a cinque notizie non lette' },
  continueReading: { label:'Continua a leggere', description:'Articoli salvati non ancora letti' },
  shortcuts: { label:'Fonti preferite', description:'Scorciatoie alle singole fonti RSS' },
};
export const DEFAULT_DASHBOARD_PREFS: DashboardPreferences = {
  visibleSections:{unread:true,sources:true,digest:true,highlights:true,continueReading:false,shortcuts:false},
  sectionOrder:[...DEFAULT_DASHBOARD_ORDER],
  visiblePlatforms:{rss:true,telegram:true,youtube:true,amazon:true},
  platformOrder:[...DEFAULT_PLATFORM_ORDER],
};
const LS_DASHBOARD_PREFS = 'feedmiao_v3_dashboard_prefs';
const LEGACY_KEY = 'feedmiao_v2_dashboard_prefs';

function sanitizeOrder<T extends string>(raw: unknown, defaults: readonly T[]): T[] {
  const values = Array.isArray(raw) ? raw.filter((v): v is T => defaults.includes(v as T)) : [];
  return [...new Set([...values, ...defaults])];
}
function sanitizeVisibility<T extends string>(raw: unknown, defaults: Record<T, boolean>): Record<T, boolean> {
  const clean = {...defaults};
  if (raw && typeof raw === 'object') {
    for (const key of Object.keys(defaults) as T[]) {
      const value = (raw as Record<string, unknown>)[key];
      if (typeof value === 'boolean') clean[key] = value;
    }
  }
  return clean;
}
export function sanitizeDashboardPrefs(raw: unknown): DashboardPreferences {
  const prefs = raw && typeof raw === 'object' ? raw as Partial<DashboardPreferences> : {};
  return {
    visibleSections:sanitizeVisibility(prefs.visibleSections, DEFAULT_DASHBOARD_PREFS.visibleSections),
    sectionOrder:sanitizeOrder(prefs.sectionOrder,DEFAULT_DASHBOARD_ORDER),
    visiblePlatforms:sanitizeVisibility(prefs.visiblePlatforms,DEFAULT_DASHBOARD_PREFS.visiblePlatforms),
    platformOrder:sanitizeOrder(prefs.platformOrder,DEFAULT_PLATFORM_ORDER),
  };
}
export function migrateDashboardPrefs(raw: unknown): DashboardPreferences {
  const old = raw && typeof raw === 'object' ? (raw as { visibleSections?: Record<string,unknown> }).visibleSections : undefined;
  // The new compact layout replaces the old product/social lists. Keep actual
  // content settings and never migrate hidden old lists into disabled source buttons.
  return sanitizeDashboardPrefs({visibleSections:{
    unread:old?.stats, highlights:old?.highlights, digest:old?.digest,
    continueReading:old?.continueReading, shortcuts:false,
  }});
}
export function loadDashboardPrefs(): DashboardPreferences {
  try {
    const raw = window.localStorage.getItem(LS_DASHBOARD_PREFS);
    if (raw) return sanitizeDashboardPrefs(JSON.parse(raw));
    const legacy = window.localStorage.getItem(LEGACY_KEY);
    if (legacy) return migrateDashboardPrefs(JSON.parse(legacy));
  } catch { /* malformed or unavailable */ }
  return sanitizeDashboardPrefs(null);
}
export function saveDashboardPrefs(prefs: DashboardPreferences): void {
  try { window.localStorage.setItem(LS_DASHBOARD_PREFS,JSON.stringify(sanitizeDashboardPrefs(prefs))); }
  catch { /* unavailable */ }
}
function move<T>(order: readonly T[], id: T, direction: -1|1): T[] {
  const next = [...order]; const idx = next.indexOf(id); const target = idx + direction;
  if (idx >= 0 && target >= 0 && target < next.length) [next[idx],next[target]]=[next[target],next[idx]];
  return next;
}
export function moveDashboardSection(prefs:DashboardPreferences,id:DashboardSectionId,direction:-1|1):DashboardPreferences {
  return {...prefs,sectionOrder:move(prefs.sectionOrder,id,direction)};
}
export function moveDashboardPlatform(prefs:DashboardPreferences,id:DashboardPlatform,direction:-1|1):DashboardPreferences {
  return {...prefs,platformOrder:move(prefs.platformOrder,id,direction)};
}

export interface TodayHighlight { article: Article; platform: NewsPlatform; keywordBoost: boolean; ts:number }
export const TODAY_HIGHLIGHT_LIMIT = 5;
export function summarizeTodayNews(
  sources: Record<NewsPlatform, readonly Article[]>, readKeys: ReadonlySet<string>, tags: readonly string[]
): { unreadCount:number; counts:Record<NewsPlatform,number>; highlights:TodayHighlight[] } {
  const counts = {rss:0, telegram:0, youtube:0};
  const seen = new Set<string>();
  const normalizedTags = tags.map(t=>t.toLowerCase().trim()).filter(t=>t.length>=2);
  const overall: TodayHighlight[] = [];
  const bestByPlatform = new Map<NewsPlatform,TodayHighlight>();
  const compare = (a:TodayHighlight,b:TodayHighlight) => Number(b.keywordBoost)-Number(a.keywordBoost) || b.ts-a.ts;
  for (const platform of ['rss','telegram','youtube'] as const) {
    for (const article of sources[platform]) {
      if (readKeys.has(article.articleKey)) continue;
      const key = article.link || article.articleKey;
      if (seen.has(key)) continue;
      seen.add(key); counts[platform]++;
      const hay = normalizedTags.length ? `${article.title} ${article.excerpt} ${article.sourceName}`.toLowerCase() : '';
      const item = {article,platform,keywordBoost:normalizedTags.some(tag=>hay.includes(tag)),ts:Date.parse(article.publishedAt)||0};
      const best = bestByPlatform.get(platform);
      if (!best || compare(item,best)<0) bestByPlatform.set(platform,item);
      // Keep at most five candidates rather than sorting and retaining the whole archive.
      if (overall.length<TODAY_HIGHLIGHT_LIMIT || compare(item,overall[overall.length-1])<0) {
        overall.push(item); overall.sort(compare); if(overall.length>TODAY_HIGHLIGHT_LIMIT) overall.pop();
      }
    }
  }
  const highlights = [...bestByPlatform.values()];
  for (const item of overall) {
    if (highlights.length>=TODAY_HIGHLIGHT_LIMIT) break;
    if (!highlights.some(h=>h.article.articleKey===item.article.articleKey)) highlights.push(item);
  }
  highlights.sort(compare);
  return {unreadCount:seen.size,counts,highlights};
}

export interface AmazonDropSummary {
  product: AmazonProduct;
  currentPrice: number;
  previousPrice: number | null;
  discountPercent: number | null;
}

/**
 * Returns enabled Amazon products that genuinely dropped in price
 * (either flagged unread drop, below target price, or strictly below
 * the immediately preceding recorded price point).
 */
export function selectAmazonPriceDrops(
  products: readonly AmazonProduct[]
): AmazonDropSummary[] {
  const drops: AmazonDropSummary[] = [];
  for (const product of products) {
    if (!product.enabled || product.currentPrice === null || product.currentPrice <= 0) {
      continue;
    }
    const sorted = [...product.priceHistory]
      .filter((p) => Number.isFinite(p.price) && p.price > 0)
      .sort((a, b) => (Date.parse(b.recordedAt) || 0) - (Date.parse(a.recordedAt) || 0));

    let previousPrice: number | null = null;
    for (const point of sorted) {
      if (Math.abs(point.price - product.currentPrice) > 0.009) {
        if (point.price > product.currentPrice) {
          previousPrice = point.price;
          break;
        }
        break;
      }
    }

    const hitTarget =
      product.targetPrice !== null && product.currentPrice <= product.targetPrice;
    const isDrop = product.hasUnreadDrop || hitTarget || previousPrice !== null;
    if (!isDrop) continue;

    const discountPercent =
      previousPrice && previousPrice > product.currentPrice
        ? Math.max(1, Math.round(((previousPrice - product.currentPrice) / previousPrice) * 100))
        : null;

    drops.push({
      product,
      currentPrice: product.currentPrice,
      previousPrice,
      discountPercent,
    });
  }

  return drops.sort((a, b) => {
    const unreadDiff =
      Number(b.product.hasUnreadDrop) - Number(a.product.hasUnreadDrop);
    if (unreadDiff !== 0) return unreadDiff;
    return (b.discountPercent ?? 0) - (a.discountPercent ?? 0);
  });
}

export interface SourceHealthSummary {
  totalEnabled: number;
  healthy: number;
  failing: FeedSource[];
}

export function summarizeFeedHealth(
  feeds: readonly FeedSource[],
  statuses: Record<string, FeedFetchStatus>
): SourceHealthSummary {
  const enabled = feeds.filter((f) => f.enabled);
  const failing: FeedSource[] = [];
  let healthy = 0;
  for (const feed of enabled) {
    const st = statuses[feed.id];
    if (st && !st.ok) {
      failing.push(feed);
    } else if (st && st.ok) {
      healthy += 1;
    }
  }
  return { totalEnabled: enabled.length, healthy, failing };
}

/**
 * Checks whether the current local time falls inside a user-configured
 * quiet-hours window (supports overnight spans such as 22:30 -> 07:30).
 */
export function isWithinQuietHours(
  startHHMM: string | undefined,
  endHHMM: string | undefined,
  now: Date = new Date()
): boolean {
  const parseMinutes = (val: string | undefined): number | null => {
    if (!val || !/^\d{2}:\d{2}$/.test(val)) return null;
    const [h, m] = val.split(':').map(Number);
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  };
  const start = parseMinutes(startHHMM);
  const end = parseMinutes(endHHMM);
  if (start === null || end === null || start === end) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  if (start < end) {
    return current >= start && current < end;
  }
  return current >= start || current < end;
}

export function formatItalianDateHeader(date: Date = new Date()): string {
  try {
    const formatted = new Intl.DateTimeFormat('it-IT', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(date);
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  } catch {
    return date.toLocaleDateString('it-IT');
  }
}
