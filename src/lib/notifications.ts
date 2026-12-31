import type { Article } from '../types/feed';

export type AutoRefreshMinutes = 5 | 10 | 0;
export type BackgroundIntervalMinutes = 15 | 30 | 60;

export interface NotificationSettings {
  enabled: boolean;
  telegramPushEnabled: boolean;
  autoRefreshMinutes: AutoRefreshMinutes;
  backgroundEnabled?: boolean;
  backgroundIntervalMinutes?: BackgroundIntervalMinutes;
  backgroundWifiOnly?: boolean;
  respectBatterySaver?: boolean;
  tags: string[];
  feedTags?: string[];
  telegramGlobalTags: string[];
  telegramSilentTags?: string[];
  quietHoursEnabled?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
}

export interface TagNotificationItem {
  id: string;
  articleKey: string;
  matchedTags: string[];
  title: string;
  sourceName: string;
  category: string;
  link: string;
  publishedAt: string;
  receivedAt: string;
  read: boolean;
  kind?: 'tag' | 'amazon_price';
  platform?: 'telegram' | 'feed';
  amazonProductId?: string;
}

export type AlertCategory = 'amazon' | 'telegram' | 'feed';
export function alertCategory(item:TagNotificationItem):AlertCategory {
  if(item.kind==='amazon_price')return 'amazon';
  if(item.platform)return item.platform;
  if(item.category.trim().toLowerCase()==='telegram')return 'telegram';
  try{const host=new URL(item.link).hostname.toLowerCase();if(['t.me','telegram.me','telegram.dog'].includes(host))return 'telegram';}catch{}
  return 'feed';
}

export interface BackgroundSyncConfigPayload {
  backgroundEnabled: boolean;
  backgroundIntervalMinutes: BackgroundIntervalMinutes;
  backgroundWifiOnly: boolean;
  respectBatterySaver: boolean;
  tagsEnabled: boolean;
  telegramPushEnabled: boolean;
  tags: string[];
  feedTags?: string[];
  telegramGlobalTags: string[];
  telegramSilentTags?: string[];
  feeds: Array<{ name: string; url: string; category: string }>;
  telegramChannels: Array<{
    username: string;
    name: string;
    category: string;
    tags: string[];
  }>;
  amazonProducts: Array<{
    id: string;
    url: string;
    title: string;
    currency: string;
    currentPrice: number | null;
    targetPrice: number | null;
    notifyOnAnyDrop: boolean;
  }>;
  notifiedKeys: string[];
  quietHoursEnabled?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  digest?: { enabled: boolean; hour: number; minute: number; maxItems: number; lastSentDate: string };
  mutedKeywords?: string[];
  digestReadKeys?: string[];
}

export interface BackgroundAmazonUpdate {
  productId: string;
  price: number;
  recordedAt: string;
  isDrop: boolean;
}

export interface BackgroundDrainedEvents {
  notifications: TagNotificationItem[];
  amazonUpdates: BackgroundAmazonUpdate[];
  notifiedKeys: string[];
  lastBgRunMs: number;
}

interface SfogliaNotificationBridgeGlobal {
  SfogliaNative?: {
    canShowNotifications?: () => boolean;
    requestNotificationPermission?: () => boolean;
    showTagNotification?: (
      notifId: number,
      title: string,
      body: string,
      tagLabel: string
    ) => boolean;
    showTagNotificationWithUrl?: (
      notifId: number,
      title: string,
      body: string,
      tagLabel: string,
      linkUrl: string,
      isPromo: boolean
    ) => boolean;
    syncBackgroundConfig?: (configJson: string) => void;
    showScheduledDigest?: (title: string, body: string) => boolean;
    drainBackgroundEvents?: () => string;
    openBatterySettings?: () => boolean;
    openAppDetailsSettings?: () => boolean;
  };
}

const LS_NOTIF_SETTINGS_KEY = 'feedmiao_notif_settings_v1';
const LS_NOTIFIED_KEYS_KEY = 'feedmiao_notified_keys_v1';
const LS_NOTIF_HISTORY_KEY = 'feedmiao_notif_history_v1';

const MAX_TAGS = 30;
const MAX_NOTIFIED_KEYS = 350;
const MAX_HISTORY_ITEMS = 40;
const VALID_INTERVALS: readonly AutoRefreshMinutes[] = [5, 10, 0];
const VALID_BG_INTERVALS: readonly BackgroundIntervalMinutes[] = [15, 30, 60];

export const DEFAULT_NOTIFICATION_SETTINGS: NotificationSettings = {
  enabled: true,
  telegramPushEnabled: true,
  autoRefreshMinutes: 5,
  backgroundEnabled: true,
  backgroundIntervalMinutes: 30,
  backgroundWifiOnly: false,
  respectBatterySaver: true,
  tags: [],
  feedTags: [],
  telegramGlobalTags: [],
  quietHoursEnabled: false,
  quietHoursStart: '22:30',
  quietHoursEnd: '07:30',
};

export const AUTO_REFRESH_OPTIONS: Array<{
  id: AutoRefreshMinutes;
  label: string;
  shortLabel: string;
}> = [
  { id: 5, label: 'Ogni 5 minuti', shortLabel: 'Auto 5 min' },
  { id: 10, label: 'Ogni 10 minuti', shortLabel: 'Auto 10 min' },
  { id: 0, label: 'Solo manuale', shortLabel: 'Manuale' },
];

export const BACKGROUND_INTERVAL_OPTIONS: Array<{
  id: BackgroundIntervalMinutes;
  label: string;
  hint: string;
}> = [
  { id: 15, label: '15 min', hint: 'Più rapido' },
  { id: 30, label: '30 min', hint: 'Bilanciato' },
  { id: 60, label: '60 min', hint: 'Risparmio' },
];

export const SUGGESTED_NOTIFICATION_TAGS = [
  'AI',
  'Apple',
  'Android',
  'Google',
  'Formula 1',
  'Calcio',
  'Cinema',
  'Spazio',
  'Economia',
  'Clima',
  'Videogiochi',
  'Europa',
] as const;

export function normalizeTagLabel(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^#+/, '')
    .slice(0, 36);
}

function normalizeForMatch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeSectionTags(raw:unknown):string[]{
  return Array.isArray(raw)?Array.from(new Map(raw.filter((x):x is string=>typeof x==='string').map(normalizeTagLabel).filter(Boolean).map(x=>[x.toLowerCase(),x])).values()).slice(0,30):[];
}
export function effectiveSectionTags(settings:NotificationSettings,isTelegram:boolean,legacy:readonly string[]=[]):string[]{
  if(isTelegram&&settings.telegramPushEnabled===false)return [];
  const all=settings.enabled?settings.tags:[];
  const scoped=isTelegram?settings.telegramGlobalTags:settings.enabled?(settings.feedTags??[]):[];
  return Array.from(new Map([...all,...scoped,...(isTelegram?legacy:[])].map(x=>[x.toLowerCase(),x])).values());
}
export function matchArticleAgainstTags(
  article: Pick<Article, 'title' | 'excerpt' | 'category' | 'sourceName'>,
  tags: readonly string[]
): string[] {
  if (!tags.length) return [];

  const haystack = normalizeForMatch(
    `${article.title} ${article.excerpt} ${article.category} ${article.sourceName}`
  );
  if (!haystack) return [];

  const matched: string[] = [];
  for (const tag of tags) {
    const normTag = normalizeForMatch(tag);
    if (!normTag) continue;

    if (normTag.length <= 3) {
      // Short tags like "AI", "F1", "UE" require word boundaries to avoid false positives (e.g. "ai" in "italia")
      const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(normTag)}(?:$|[^a-z0-9])`, 'i');
      if (re.test(haystack)) {
        matched.push(tag);
      }
    } else if (haystack.includes(normTag)) {
      matched.push(tag);
    }
  }

  return matched;
}

export function normalizeTelegramSilentTags(raw:unknown):string[]{
  return Array.isArray(raw)?Array.from(new Set(raw.filter((x):x is string=>typeof x==='string').map(x=>normalizeTagLabel(x).toLowerCase()).filter(Boolean))).slice(0,100):[];
}
export function filterTelegramAlertTags(tags:readonly string[], muted:unknown):string[]{
  const silent=new Set(normalizeTelegramSilentTags(muted));
  return tags.filter(tag=>!silent.has(tag.toLowerCase()));
}
export function readNotificationSettings(): NotificationSettings {
  if (typeof window === 'undefined') return DEFAULT_NOTIFICATION_SETTINGS;
  try {
    const raw = window.localStorage.getItem(LS_NOTIF_SETTINGS_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<NotificationSettings>;
    const interval = VALID_INTERVALS.includes(parsed.autoRefreshMinutes as AutoRefreshMinutes)
      ? (parsed.autoRefreshMinutes as AutoRefreshMinutes)
      : 5;
    const tags = Array.isArray(parsed.tags)
      ? Array.from(
          new Set(
            parsed.tags
              .filter((t): t is string => typeof t === 'string')
              .map(normalizeTagLabel)
              .filter(Boolean)
          )
        ).slice(0, MAX_TAGS)
      : [];
    const telegramGlobalTags = Array.isArray(parsed.telegramGlobalTags)
      ? Array.from(
          new Set(
            parsed.telegramGlobalTags
              .filter((t): t is string => typeof t === 'string')
              .map(normalizeTagLabel)
              .filter(Boolean)
          )
        ).slice(0, MAX_TAGS)
      : [];
    const bgInterval = VALID_BG_INTERVALS.includes(
      parsed.backgroundIntervalMinutes as BackgroundIntervalMinutes
    )
      ? (parsed.backgroundIntervalMinutes as BackgroundIntervalMinutes)
      : 30;
    return {
      enabled: parsed.enabled !== false,
      telegramPushEnabled: parsed.telegramPushEnabled !== false,
      autoRefreshMinutes: interval,
      backgroundEnabled: parsed.backgroundEnabled !== false,
      backgroundIntervalMinutes: bgInterval,
      backgroundWifiOnly: parsed.backgroundWifiOnly === true,
      respectBatterySaver: parsed.respectBatterySaver !== false,
      tags,
      feedTags: normalizeSectionTags(parsed.feedTags),
      telegramGlobalTags,
      telegramSilentTags: normalizeTelegramSilentTags(parsed.telegramSilentTags),
      quietHoursEnabled: parsed.quietHoursEnabled === true,
      quietHoursStart:
        typeof parsed.quietHoursStart === 'string' && /^\d{2}:\d{2}$/.test(parsed.quietHoursStart)
          ? parsed.quietHoursStart
          : '22:30',
      quietHoursEnd:
        typeof parsed.quietHoursEnd === 'string' && /^\d{2}:\d{2}$/.test(parsed.quietHoursEnd)
          ? parsed.quietHoursEnd
          : '07:30',
    };
  } catch {
    return DEFAULT_NOTIFICATION_SETTINGS;
  }
}

export function writeNotificationSettings(settings: NotificationSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LS_NOTIF_SETTINGS_KEY,
      JSON.stringify({
        enabled: Boolean(settings.enabled),
        telegramPushEnabled: settings.telegramPushEnabled !== false,
        autoRefreshMinutes: VALID_INTERVALS.includes(settings.autoRefreshMinutes)
          ? settings.autoRefreshMinutes
          : 5,
        backgroundEnabled: settings.backgroundEnabled !== false,
        backgroundIntervalMinutes: VALID_BG_INTERVALS.includes(
          settings.backgroundIntervalMinutes as BackgroundIntervalMinutes
        )
          ? settings.backgroundIntervalMinutes
          : 30,
        backgroundWifiOnly: settings.backgroundWifiOnly === true,
        respectBatterySaver: settings.respectBatterySaver !== false,
        tags: settings.tags.slice(0, MAX_TAGS),
        feedTags: normalizeSectionTags(settings.feedTags),
        telegramGlobalTags: (settings.telegramGlobalTags ?? []).slice(0, MAX_TAGS),
        telegramSilentTags: normalizeTelegramSilentTags(settings.telegramSilentTags),
        quietHoursEnabled: settings.quietHoursEnabled === true,
        quietHoursStart:
          typeof settings.quietHoursStart === 'string' &&
          /^\d{2}:\d{2}$/.test(settings.quietHoursStart)
            ? settings.quietHoursStart
            : '22:30',
        quietHoursEnd:
          typeof settings.quietHoursEnd === 'string' &&
          /^\d{2}:\d{2}$/.test(settings.quietHoursEnd)
            ? settings.quietHoursEnd
            : '07:30',
      })
    );
  } catch {
    // Ignore storage error
  }
}

export function readNotifiedArticleKeys(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_NOTIFIED_KEYS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((k): k is string => typeof k === 'string' && Boolean(k.trim()))
      .slice(-MAX_NOTIFIED_KEYS);
  } catch {
    return [];
  }
}

export function writeNotifiedArticleKeys(keys: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LS_NOTIFIED_KEYS_KEY,
      JSON.stringify(keys.slice(-MAX_NOTIFIED_KEYS))
    );
  } catch {
    // Ignore storage error
  }
}

export function readNotificationHistory(): TagNotificationItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_NOTIF_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const clean: TagNotificationItem[] = [];
    for (const item of parsed.slice(0, MAX_HISTORY_ITEMS)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<TagNotificationItem>;
      if (typeof rec.id !== 'string' || typeof rec.title !== 'string') continue;
      clean.push({
        id: rec.id,
        articleKey: typeof rec.articleKey === 'string' ? rec.articleKey : rec.id,
        matchedTags: Array.isArray(rec.matchedTags)
          ? rec.matchedTags.filter((t): t is string => typeof t === 'string').slice(0, 6)
          : [],
        title: rec.title.slice(0, 300),
        sourceName: typeof rec.sourceName === 'string' ? rec.sourceName.slice(0, 120) : 'FeedMiao',
        category: typeof rec.category === 'string' ? rec.category.slice(0, 40) : 'Generale',
        link: typeof rec.link === 'string' ? rec.link : '',
        publishedAt: typeof rec.publishedAt === 'string' ? rec.publishedAt : '',
        receivedAt: typeof rec.receivedAt === 'string' ? rec.receivedAt : new Date().toISOString(),
        read: Boolean(rec.read),
        kind: rec.kind === 'amazon_price' ? 'amazon_price' : undefined,
        platform: rec.platform==='telegram'||rec.platform==='feed'?rec.platform:undefined,
        amazonProductId:
          typeof rec.amazonProductId === 'string' ? rec.amazonProductId.slice(0, 80) : undefined,
      });
    }
    return clean;
  } catch {
    return [];
  }
}

export function writeNotificationHistory(items: TagNotificationItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LS_NOTIF_HISTORY_KEY,
      JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS))
    );
  } catch {
    // Ignore storage error
  }
}

export function sanitizeNotificationSettingsInput(raw: unknown): NotificationSettings | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<NotificationSettings>;
  const interval = VALID_INTERVALS.includes(rec.autoRefreshMinutes as AutoRefreshMinutes)
    ? (rec.autoRefreshMinutes as AutoRefreshMinutes)
    : 5;
  const tags = Array.isArray(rec.tags)
    ? Array.from(
        new Set(
          rec.tags
            .filter((t): t is string => typeof t === 'string')
            .map(normalizeTagLabel)
            .filter(Boolean)
        )
      ).slice(0, MAX_TAGS)
    : [];
  const telegramGlobalTags = Array.isArray(rec.telegramGlobalTags)
    ? Array.from(
        new Set(
          rec.telegramGlobalTags
            .filter((t): t is string => typeof t === 'string')
            .map(normalizeTagLabel)
            .filter(Boolean)
        )
      ).slice(0, MAX_TAGS)
    : [];
  const bgInterval = VALID_BG_INTERVALS.includes(
    rec.backgroundIntervalMinutes as BackgroundIntervalMinutes
  )
    ? (rec.backgroundIntervalMinutes as BackgroundIntervalMinutes)
    : 30;
  return {
    enabled: typeof rec.enabled === 'boolean' ? rec.enabled : true,
    telegramPushEnabled:
      typeof rec.telegramPushEnabled === 'boolean' ? rec.telegramPushEnabled : true,
    autoRefreshMinutes: interval,
    backgroundEnabled:
      typeof rec.backgroundEnabled === 'boolean' ? rec.backgroundEnabled : true,
    backgroundIntervalMinutes: bgInterval,
    backgroundWifiOnly: rec.backgroundWifiOnly === true,
    respectBatterySaver: rec.respectBatterySaver !== false,
    tags,
    feedTags: normalizeSectionTags(rec.feedTags),
    telegramGlobalTags,
    telegramSilentTags: normalizeTelegramSilentTags(rec.telegramSilentTags),
    quietHoursEnabled: rec.quietHoursEnabled === true,
    quietHoursStart:
      typeof rec.quietHoursStart === 'string' && /^\d{2}:\d{2}$/.test(rec.quietHoursStart)
        ? rec.quietHoursStart
        : '22:30',
    quietHoursEnd:
      typeof rec.quietHoursEnd === 'string' && /^\d{2}:\d{2}$/.test(rec.quietHoursEnd)
        ? rec.quietHoursEnd
        : '07:30',
  };
}

// --- Native Android + Web Notification Delivery ---

export function hasNativeNotifications(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as SfogliaNotificationBridgeGlobal;
  return typeof win.SfogliaNative?.showTagNotification === 'function';
}

export function hasNativeBackgroundSync(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as SfogliaNotificationBridgeGlobal;
  return typeof win.SfogliaNative?.syncBackgroundConfig === 'function';
}

export function hasNativeBackgroundDigest(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as SfogliaNotificationBridgeGlobal;
  return typeof win.SfogliaNative?.showScheduledDigest === 'function' && hasNativeBackgroundSync();
}

export function syncNativeBackgroundConfig(payload: BackgroundSyncConfigPayload): void {
  if (typeof window === 'undefined') return;
  const win = window as unknown as SfogliaNotificationBridgeGlobal;
  if (typeof win.SfogliaNative?.syncBackgroundConfig !== 'function') return;
  try {
    win.SfogliaNative.syncBackgroundConfig(JSON.stringify(payload));
  } catch {
    // Ignore sync errors
  }
}

export function drainNativeBackgroundEvents(): BackgroundDrainedEvents | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as SfogliaNotificationBridgeGlobal;
  if (typeof win.SfogliaNative?.drainBackgroundEvents !== 'function') return null;
  try {
    const raw = win.SfogliaNative.drainBackgroundEvents();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BackgroundDrainedEvents>;
    const notifications = Array.isArray(parsed.notifications)
      ? parsed.notifications.filter(
          (n): n is TagNotificationItem =>
            Boolean(n && typeof n === 'object' && typeof n.id === 'string' && typeof n.title === 'string')
        )
      : [];
    const amazonUpdates = Array.isArray(parsed.amazonUpdates)
      ? parsed.amazonUpdates.filter(
          (u): u is BackgroundAmazonUpdate =>
            Boolean(
              u &&
                typeof u === 'object' &&
                typeof u.productId === 'string' &&
                typeof u.price === 'number' &&
                Number.isFinite(u.price) &&
                u.price > 0 &&
                typeof u.recordedAt === 'string' &&
                Number.isFinite(Date.parse(u.recordedAt)) &&
                typeof u.isDrop === 'boolean'
            )
        )
      : [];
    const notifiedKeys = Array.isArray(parsed.notifiedKeys)
      ? parsed.notifiedKeys.filter((k): k is string => typeof k === 'string' && Boolean(k.trim()))
      : [];
    return {
      notifications,
      amazonUpdates,
      notifiedKeys,
      lastBgRunMs: typeof parsed.lastBgRunMs === 'number' ? parsed.lastBgRunMs : 0,
    };
  } catch {
    return null;
  }
}

export function getNotificationPermissionState(): 'granted' | 'denied' | 'default' | 'unsupported' {
  if (typeof window === 'undefined') return 'unsupported';
  const win = window as unknown as SfogliaNotificationBridgeGlobal;
  if (typeof win.SfogliaNative?.canShowNotifications === 'function') {
    try {
      return win.SfogliaNative.canShowNotifications() ? 'granted' : 'default';
    } catch {
      return 'default';
    }
  }
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<'granted' | 'denied' | 'default' | 'unsupported'> {
  if (typeof window === 'undefined') return 'unsupported';
  const win = window as unknown as SfogliaNotificationBridgeGlobal;
  if (typeof win.SfogliaNative?.requestNotificationPermission === 'function') {
    try {
      const granted = Boolean(win.SfogliaNative.requestNotificationPermission());
      return granted ? 'granted' : getNotificationPermissionState();
    } catch {
      return 'default';
    }
  }
  if (typeof Notification === 'undefined') return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function openNativeNotificationSettings(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as SfogliaNotificationBridgeGlobal;
  if (typeof win.SfogliaNative?.openAppDetailsSettings === 'function') {
    try {
      return Boolean(win.SfogliaNative.openAppDetailsSettings());
    } catch {
      return false;
    }
  }
  return false;
}

let notifIdSeq = 1000;

export function dispatchSystemTagNotification(item: TagNotificationItem): boolean {
  if (typeof window === 'undefined') return false;
  const tagLabel = item.matchedTags.slice(0, 2).join(', ') || 'Nuovo articolo';
  const notifTitle = `#${tagLabel} · ${item.sourceName}`;
  const notifBody = item.title;

  const win = window as unknown as SfogliaNotificationBridgeGlobal;
  if (typeof win.SfogliaNative?.showTagNotificationWithUrl === 'function') {
    try {
      notifIdSeq = (notifIdSeq + 1) % 100000;
      return Boolean(
        win.SfogliaNative.showTagNotificationWithUrl(
          notifIdSeq,
          notifTitle,
          notifBody,
          tagLabel,
          item.link || '',
          item.kind === 'amazon_price'
        )
      );
    } catch {
      return false;
    }
  }
  if (typeof win.SfogliaNative?.showTagNotification === 'function') {
    try {
      notifIdSeq = (notifIdSeq + 1) % 100000;
      return Boolean(
        win.SfogliaNative.showTagNotification(
          notifIdSeq,
          notifTitle,
          notifBody,
          tagLabel
        )
      );
    } catch {
      return false;
    }
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const n = new Notification(notifTitle, {
        body: notifBody,
        icon: '/app-icon.png',
        tag: item.articleKey,
      });
      n.onclick = () => {
        window.focus();
        n.close();
      };
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export function dispatchSystemPriceDropNotification(params: {
  productId: string;
  productTitle: string;
  previousPrice: number;
  currentPrice: number;
  formattedPrev: string;
  formattedCurr: string;
  percentDrop: number;
  hitTarget: boolean;
  linkUrl?: string;
}): boolean {
  if (typeof window === 'undefined') return false;
  const tagLabel = params.hitTarget
    ? 'Obiettivo raggiunto'
    : `Ribasso -${params.percentDrop}%`;
  const notifTitle = params.hitTarget
    ? `Prezzo obiettivo raggiunto · ${params.formattedCurr}`
    : `Prezzo in calo (-${params.percentDrop}%) · ${params.formattedCurr}`;
  const notifBody = `${params.productTitle} (prima ${params.formattedPrev})`;

  const win = window as unknown as SfogliaNotificationBridgeGlobal;
  if (typeof win.SfogliaNative?.showTagNotificationWithUrl === 'function') {
    try {
      notifIdSeq = (notifIdSeq + 1) % 100000;
      return Boolean(
        win.SfogliaNative.showTagNotificationWithUrl(
          notifIdSeq,
          notifTitle,
          notifBody,
          tagLabel,
          params.linkUrl || '',
          true
        )
      );
    } catch {
      return false;
    }
  }
  if (typeof win.SfogliaNative?.showTagNotification === 'function') {
    try {
      notifIdSeq = (notifIdSeq + 1) % 100000;
      return Boolean(
        win.SfogliaNative.showTagNotification(
          notifIdSeq,
          notifTitle,
          notifBody,
          tagLabel
        )
      );
    } catch {
      return false;
    }
  }

  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try {
      const n = new Notification(notifTitle, {
        body: notifBody,
        icon: '/app-icon.png',
        tag: `amazon_drop_${params.productId}`,
      });
      n.onclick = () => {
        window.focus();
        n.close();
      };
      return true;
    } catch {
      return false;
    }
  }

  return false;
}



/** Match the article URL independently of tracking parameters, title and fragment. */
export function normalizedAlertUrl(link:string):string {
 try{
  const u=new URL(link);if(u.protocol!=='http:'&&u.protocol!=='https:')return '';
  const params=new URLSearchParams(u.search);for(const name of Array.from(params.keys()))if(/^utm_/i.test(name)||/^(fbclid|gclid|igshid)$/i.test(name))params.delete(name);
  params.sort();const q=params.toString();return u.host.toLowerCase()+(u.pathname.replace(/\/+$/,'')||'/')+(q?'?'+q:'');
 }catch{return '';}
}
