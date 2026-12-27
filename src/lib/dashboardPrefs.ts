import type { AmazonProduct } from './amazon';
import type { FeedFetchStatus, FeedSource } from '../types/feed';

export type DashboardSectionId =
  | 'stats'
  | 'highlights'
  | 'digest'
  | 'drops'
  | 'social'
  | 'continueReading'
  | 'shortcuts';

export interface DashboardPreferences {
  visibleSections: Record<DashboardSectionId, boolean>;
  sectionOrder: DashboardSectionId[];
}

export const DEFAULT_DASHBOARD_ORDER: DashboardSectionId[] = [
  'stats',
  'highlights',
  'digest',
  'drops',
  'social',
  'continueReading',
  'shortcuts',
];

export const DASHBOARD_SECTION_META: Record<
  DashboardSectionId,
  { label: string; description: string }
> = {
  stats: {
    label: 'Riepilogo rapido',
    description: 'Notizie da leggere, letture e tempo di lettura di oggi',
  },
  highlights: {
    label: 'Da non perdere',
    description: 'Ultime notizie non lette e articoli legati alle tue parole chiave',
  },
  digest: {
    label: 'Il tuo digest',
    description: 'Ultimo riepilogo ricevuto, anche dopo aver chiuso la notifica',
  },
  drops: {
    label: 'Prezzi in calo',
    description: 'Prodotti Amazon scesi di prezzo rispetto alla rilevazione precedente',
  },
  social: {
    label: 'Telegram e YouTube',
    description: 'Ultimi aggiornamenti dai canali seguiti su Telegram e YouTube',
  },
  continueReading: {
    label: 'Da continuare a leggere',
    description: 'Articoli salvati non ancora letti',
  },
  shortcuts: {
    label: 'Fonti preferite',
    description: 'Accesso veloce alle tue fonti RSS, Telegram e YouTube',
  },
};

export const DEFAULT_DASHBOARD_PREFS: DashboardPreferences = {
  visibleSections: {
    stats: true,
    highlights: true,
    digest: true,
    drops: true,
    social: true,
    continueReading: false,
    shortcuts: true,
  },
  sectionOrder: [...DEFAULT_DASHBOARD_ORDER],
};

const LS_DASHBOARD_PREFS = 'feedmiao_v2_dashboard_prefs';

export function loadDashboardPrefs(): DashboardPreferences {
  if (typeof window === 'undefined') return DEFAULT_DASHBOARD_PREFS;
  try {
    const raw = window.localStorage.getItem(LS_DASHBOARD_PREFS);
    if (!raw) return DEFAULT_DASHBOARD_PREFS;
    const parsed = JSON.parse(raw) as Partial<DashboardPreferences>;
    const vis: Record<DashboardSectionId, boolean> = {
      ...DEFAULT_DASHBOARD_PREFS.visibleSections,
    };
    if (parsed.visibleSections && typeof parsed.visibleSections === 'object') {
      for (const id of DEFAULT_DASHBOARD_ORDER) {
        if (typeof parsed.visibleSections[id] === 'boolean') {
          vis[id] = parsed.visibleSections[id];
        }
      }
    }
    const orderSet = new Set<DashboardSectionId>();
    const order: DashboardSectionId[] = [];
    if (Array.isArray(parsed.sectionOrder)) {
      for (const item of parsed.sectionOrder) {
        if (
          typeof item === 'string' &&
          DEFAULT_DASHBOARD_ORDER.includes(item as DashboardSectionId) &&
          !orderSet.has(item as DashboardSectionId)
        ) {
          orderSet.add(item as DashboardSectionId);
          order.push(item as DashboardSectionId);
        }
      }
    }
    for (const id of DEFAULT_DASHBOARD_ORDER) {
      if (!orderSet.has(id)) {
        const highlightIndex = order.indexOf('highlights');
        if (id === 'digest' && highlightIndex >= 0) order.splice(highlightIndex + 1, 0, id);
        else order.push(id);
      }
    }
    return { visibleSections: vis, sectionOrder: order };
  } catch {
    return DEFAULT_DASHBOARD_PREFS;
  }
}

export function saveDashboardPrefs(prefs: DashboardPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_DASHBOARD_PREFS, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

export function moveDashboardSection(
  prefs: DashboardPreferences,
  id: DashboardSectionId,
  direction: -1 | 1
): DashboardPreferences {
  const nextOrder = [...prefs.sectionOrder];
  const idx = nextOrder.indexOf(id);
  const targetIdx = idx + direction;
  if (idx < 0 || targetIdx < 0 || targetIdx >= nextOrder.length) return prefs;
  [nextOrder[idx], nextOrder[targetIdx]] = [nextOrder[targetIdx], nextOrder[idx]];
  return { ...prefs, sectionOrder: nextOrder };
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
