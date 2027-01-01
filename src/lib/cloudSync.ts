import {restrictArticle} from './editorialRegistry.ts';
import {mergeReadingSync} from './readingStatsSync';
import {sanitizeDashboardPrefs} from './dashboardPrefs';
import {canonicalFeedEndpoint} from './feedUrl';
import {saveContribution,DEFAULT_CONTRIBUTION} from './contributionPrefs';
import {decodeCloudPalettes,decodeCloudFeedView,decodeCloudToday,decodeCloudReading,decodeCloudFeedTags,encodeCloudPreferenceEnvelope,type CloudPreferenceExtras} from './cloudPreferenceExtras';
import {DEFAULT_FEED_VIEW} from './feedViewPrefs';
import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  runTransaction,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  isSafeHttpUrl,
  type ColorPalette,
  type DesignStyle,
  type FeedSource,
  type FontPreset,
  type TextSize,
  type ThemeMode,
} from '../types/feed';
import type { AmazonPricePoint, AmazonProduct } from './amazon';
import { OperationType, db, handleFirestoreError } from './firebase';
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  normalizeTagLabel,
  type AutoRefreshMinutes,
  type BackgroundIntervalMinutes,
  type NotificationSettings,
} from './notifications';
import type { SavedArticle } from './savedArticles';
import type { TelegramChannel } from './telegram';
import {
  DEFAULT_TTS_RATE,
  DEFAULT_TTS_VOICE,
  TTS_RATE_OPTIONS,
  VALID_TTS_VOICES,
  type TtsRate,
  type TtsVoiceId,
} from './tts';
import type { WidgetTextSize } from './widgetSettings';

// Volumetric bounds matching firebase-blueprint.json & firestore.rules verbatim
const LIMITS = {
  maxFeeds: 100,
  maxSaved: 200,
  maxTelegram: 25,
  maxAmazon: 40,
  maxCustomCategories: 30,
  maxDismissedSites: 120,
  maxTags: 30,
  maxTelegramTags: 20,
  maxPriceHistory: 60,
  maxTombstonesFeeds: 150,
  maxTombstonesSaved: 250,
  maxTombstonesTelegram: 100,
  maxTombstonesAmazon: 100,
  tombstoneRetentionMs: 90 * 24 * 60 * 60 * 1000,
  idMax: 128,
} as const;

const LS_TOMBSTONES_LEGACY_KEY = 'feedmiao_cloud_tombstones_v1';
const LS_TOMBSTONES_UID_PREFIX = 'feedmiao_cloud_tombstones_v2_';

export type SyncCollectionName = 'feeds' | 'saved' | 'telegram' | 'amazon';

export interface CloudTombstones {
  feeds: Record<string, number>;
  saved: Record<string, number>;
  telegram: Record<string, number>;
  amazon: Record<string, number>;
}

const TOMBSTONE_LIMITS: Record<SyncCollectionName, number> = {
  feeds: LIMITS.maxTombstonesFeeds,
  saved: LIMITS.maxTombstonesSaved,
  telegram: LIMITS.maxTombstonesTelegram,
  amazon: LIMITS.maxTombstonesAmazon,
};

export function createEmptyTombstones(): CloudTombstones {
  return { feeds: {}, saved: {}, telegram: {}, amazon: {} };
}

function pruneTombstoneBucket(
  raw: Record<string, number>,
  maxItems: number,
  nowMs: number
): Record<string, number> {
  const cutoff = nowMs - LIMITS.tombstoneRetentionMs;
  const entries = Object.entries(raw)
    .filter(([id, ts]) => Boolean(id) && id.length <= LIMITS.idMax && SAFE_ID_RE.test(id) && Number.isFinite(ts) && ts >= cutoff)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxItems);
  const out: Record<string, number> = {};
  for (const [id, ts] of entries) {
    out[id] = Math.floor(ts);
  }
  return out;
}

export function mergeTombstones(
  a: CloudTombstones,
  b: CloudTombstones,
  nowMs = Date.now()
): CloudTombstones {
  const mergeBucket = (col: SyncCollectionName): Record<string, number> => {
    const combined: Record<string, number> = {};
    for (const [k, v] of Object.entries(a[col])) {
      if (Number.isFinite(v) && v > 0) combined[k] = Math.floor(v);
    }
    for (const [k, v] of Object.entries(b[col])) {
      if (Number.isFinite(v) && v > 0) {
        const prev = combined[k] ?? 0;
        if (v > prev) combined[k] = Math.floor(v);
      }
    }
    return pruneTombstoneBucket(combined, TOMBSTONE_LIMITS[col], nowMs);
  };
  return {
    feeds: mergeBucket('feeds'),
    saved: mergeBucket('saved'),
    telegram: mergeBucket('telegram'),
    amazon: mergeBucket('amazon'),
  };
}

export function hasAnyTombstone(t: CloudTombstones): boolean {
  return (
    Object.keys(t.feeds).length > 0 ||
    Object.keys(t.saved).length > 0 ||
    Object.keys(t.telegram).length > 0 ||
    Object.keys(t.amazon).length > 0
  );
}

function encodeTombstoneBucket(
  bucket: Record<string, number>,
  maxItems: number,
  nowMs: number
): string[] {
  const pruned = pruneTombstoneBucket(bucket, maxItems, nowMs);
  return Object.entries(pruned)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxItems)
    .map(([id, ts]) => `${id}|${Math.floor(ts)}`);
}

function decodeTombstoneBucket(raw: unknown, maxItems: number, nowMs: number): Record<string, number> {
  if (!Array.isArray(raw)) return {};
  const map: Record<string, number> = {};
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const sep = entry.lastIndexOf('|');
    if (sep <= 0) continue;
    const id = entry.slice(0, sep);
    const ts = Number(entry.slice(sep + 1));
    if (!id || id.length > LIMITS.idMax || !SAFE_ID_RE.test(id)) continue;
    if (!Number.isFinite(ts) || ts <= 0) continue;
    const prev = map[id] ?? 0;
    if (ts > prev) map[id] = Math.floor(ts);
  }
  return pruneTombstoneBucket(map, maxItems, nowMs);
}

export function serializeTombstones(uid: string, tombstones: CloudTombstones, nowMs = Date.now()) {
  return {
    ownerId: uid,
    feeds: encodeTombstoneBucket(tombstones.feeds, LIMITS.maxTombstonesFeeds, nowMs),
    saved: encodeTombstoneBucket(tombstones.saved, LIMITS.maxTombstonesSaved, nowMs),
    telegram: encodeTombstoneBucket(tombstones.telegram, LIMITS.maxTombstonesTelegram, nowMs),
    amazon: encodeTombstoneBucket(tombstones.amazon, LIMITS.maxTombstonesAmazon, nowMs),
  };
}

export function deserializeTombstones(raw: Record<string, unknown>, nowMs = Date.now()): CloudTombstones {
  return {
    feeds: decodeTombstoneBucket(raw.feeds, LIMITS.maxTombstonesFeeds, nowMs),
    saved: decodeTombstoneBucket(raw.saved, LIMITS.maxTombstonesSaved, nowMs),
    telegram: decodeTombstoneBucket(raw.telegram, LIMITS.maxTombstonesTelegram, nowMs),
    amazon: decodeTombstoneBucket(raw.amazon, LIMITS.maxTombstonesAmazon, nowMs),
  };
}

function getTombstonesStorageKey(uid?: string | null): string {
  if (uid && SAFE_ID_RE.test(uid)) {
    return `${LS_TOMBSTONES_UID_PREFIX}${uid}`;
  }
  return LS_TOMBSTONES_LEGACY_KEY;
}

export function loadLocalTombstones(uid?: string | null): CloudTombstones {
  if (typeof window === 'undefined') return createEmptyTombstones();
  try {
    const raw = window.localStorage.getItem(getTombstonesStorageKey(uid));
    if (!raw) return createEmptyTombstones();
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return createEmptyTombstones();
    return deserializeTombstones(parsed as Record<string, unknown>);
  } catch {
    return createEmptyTombstones();
  }
}

export function saveLocalTombstones(tombstones: CloudTombstones, uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const encoded = serializeTombstones(uid && SAFE_ID_RE.test(uid) ? uid : 'local', tombstones);
    window.localStorage.setItem(
      getTombstonesStorageKey(uid),
      JSON.stringify({
        feeds: encoded.feeds,
        saved: encoded.saved,
        telegram: encoded.telegram,
        amazon: encoded.amazon,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function clearLocalTombstones(uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(getTombstonesStorageKey(uid));
  } catch {
    // Ignore storage errors
  }
}

const LS_ACCOUNT_SNAPSHOT_PREFIX = 'feedmiao_local_snapshot_v1_';

export interface LocalAccountSnapshot {
  preferences: CloudPreferencesPayload | null;
  feeds: FeedSource[];
  savedArticles: SavedArticle[];
  telegramChannels: TelegramChannel[];
  amazonProducts: AmazonProduct[];
  savedAt: string;
}

function getAccountSnapshotKey(uid: string): string | null {
  if (!uid || !SAFE_ID_RE.test(uid)) return null;
  return `${LS_ACCOUNT_SNAPSHOT_PREFIX}${uid}`;
}

export function saveLocalAccountSnapshot(
  uid: string,
  snapshot: Omit<LocalAccountSnapshot, 'savedAt'>
): boolean {
  if (typeof window === 'undefined') return false;
  const key = getAccountSnapshotKey(uid);
  if (!key) return false;
  try {
    const payload: LocalAccountSnapshot = {
      preferences: snapshot.preferences ?? null,
      feeds: Array.isArray(snapshot.feeds) ? snapshot.feeds.slice(0, LIMITS.maxFeeds) : [],
      savedArticles: Array.isArray(snapshot.savedArticles)
        ? snapshot.savedArticles.slice(0, LIMITS.maxSaved).map(a=>restrictArticle(a,true))
        : [],
      telegramChannels: Array.isArray(snapshot.telegramChannels)
        ? snapshot.telegramChannels.slice(0, LIMITS.maxTelegram)
        : [],
      amazonProducts: Array.isArray(snapshot.amazonProducts)
        ? snapshot.amazonProducts.slice(0, LIMITS.maxAmazon)
        : [],
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(key, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function loadLocalAccountSnapshot(uid: string): LocalAccountSnapshot | null {
  if (typeof window === 'undefined') return null;
  const key = getAccountSnapshotKey(uid);
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalAccountSnapshot> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      preferences:
        parsed.preferences && typeof parsed.preferences === 'object'
          ? (parsed.preferences as CloudPreferencesPayload)
          : null,
      feeds: Array.isArray(parsed.feeds) ? parsed.feeds.slice(0, LIMITS.maxFeeds) : [],
      savedArticles: Array.isArray(parsed.savedArticles)
        ? parsed.savedArticles.slice(0, LIMITS.maxSaved).map(a=>restrictArticle(a,true))
        : [],
      telegramChannels: Array.isArray(parsed.telegramChannels)
        ? parsed.telegramChannels.slice(0, LIMITS.maxTelegram)
        : [],
      amazonProducts: Array.isArray(parsed.amazonProducts)
        ? parsed.amazonProducts.slice(0, LIMITS.maxAmazon)
        : [],
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
    };
  } catch {
    return null;
  }
}

export function clearLocalAccountSnapshot(uid: string): void {
  if (typeof window === 'undefined') return;
  const key = getAccountSnapshotKey(uid);
  if (!key) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]+$/;
const VALID_THEMES: readonly ThemeMode[] = ['light', 'dark', 'auto'];
const VALID_DESIGNS: readonly DesignStyle[] = ['minimal', 'drawer'];
const VALID_PALETTES: readonly ColorPalette[] = [
  'violet',
  'sage',
  'ocean',
  'terracotta',
  'graphite',
  'magenta',
  'coral',
  'crimson',
  'amber',
  'lime',
  'cyan',
  'cobalt',
];
const VALID_TEXT_SIZES: readonly TextSize[] = ['sm', 'md', 'lg', 'xl'];
const VALID_FONT_PRESETS: readonly FontPreset[] = [
  'space',
  'playfair',
  'sora',
  'instrument',
  'outfit',
  'jakarta',
  'manrope',
  'lora',
];
const VALID_AUTO_REFRESH: readonly AutoRefreshMinutes[] = [0, 5, 10];
const VALID_BG_INTERVALS: readonly BackgroundIntervalMinutes[] = [15, 30, 60];
const VALID_AVAIL = ['available', 'out_of_stock', 'unknown'] as const;

export interface CloudPreferencesPayload extends CloudPreferenceExtras {
  theme: ThemeMode;
  designStyle: DesignStyle;
  colorPalette: ColorPalette;
  textSize: TextSize;
  fontPreset: FontPreset;
  ttsVoice: TtsVoiceId;
  ttsDeviceVoiceUri: string;
  ttsRate: TtsRate;
  widgetTextSize: WidgetTextSize;
  customCategories: string[];
  dismissedSiteIds: string[];
  notificationSettings: NotificationSettings;
  trackingEnabled: boolean;
}

export function createDefaultCloudPreferences(): CloudPreferencesPayload {
  return {
    personalPalettes: {palettes:[],activeId:null},
    feedView: {...DEFAULT_FEED_VIEW},
    dashboard:sanitizeDashboardPrefs(null),
    weather:{sync:false,place:null},
    reading:{schema:1,clearedAt:0,sessions:[]},
    feedTags:[],
    theme: 'light',
    designStyle: 'minimal',
    colorPalette: 'violet',
    textSize: 'md',
    fontPreset: 'outfit',
    ttsVoice: DEFAULT_TTS_VOICE,
    ttsDeviceVoiceUri: '',
    ttsRate: DEFAULT_TTS_RATE,
    widgetTextSize: 'md',
    customCategories: [],
    dismissedSiteIds: [],
    notificationSettings: {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      tags: [],
      telegramGlobalTags: [],
    },
    trackingEnabled: true,
  };
}

export interface CloudSnapshotData {
  preferences: CloudPreferencesPayload | null;
  tombstones: CloudTombstones | null;
  feeds: FeedSource[];
  savedArticles: SavedArticle[];
  telegramChannels: TelegramChannel[];
  amazonProducts: AmazonProduct[];
}

function stableHash32(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export function toSafeDocId(prefix: string, rawKey: string): string {
  const clean = rawKey.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  if (clean && `${prefix}${clean}`.length <= LIMITS.idMax && SAFE_ID_RE.test(`${prefix}${clean}`)) {
    if (clean === rawKey) return `${prefix}${clean}`;
  }
  const slug = clean.slice(0, 48);
  const hash = stableHash32(rawKey);
  const combined = slug ? `${prefix}${slug}_${hash}` : `${prefix}${hash}`;
  return combined.slice(0, LIMITS.idMax);
}

export function feedDocId(feed: FeedSource): string {
  if (feed.id && feed.id.length <= LIMITS.idMax && SAFE_ID_RE.test(feed.id)) {
    return feed.id;
  }
  return toSafeDocId('feed_', feed.url || feed.id);
}

export function savedDocId(articleKey: string): string {
  return toSafeDocId('sav_', articleKey);
}

export function telegramDocId(channel: TelegramChannel): string {
  if (channel.id && channel.id.length <= 64 && SAFE_ID_RE.test(channel.id)) {
    return channel.id;
  }
  return toSafeDocId('tg_', channel.username);
}

export function amazonDocId(productId: string): string {
  return toSafeDocId('amz_', productId);
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function clampSafeUrl(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim().slice(0, maxLen);
  return isSafeHttpUrl(trimmed) ? trimmed : fallback;
}

function clampStringList(raw: unknown, maxItems: number, maxLen: number, tagMode = false): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = tagMode ? normalizeTagLabel(item).slice(0, maxLen) : item.trim().slice(0, maxLen);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function sanitizeOptionalPrice(val: unknown): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return null;
  if (val > 1000000) return 1000000;
  return Math.round(val * 100) / 100;
}

// --- Serializers matching firestore.rules field sets verbatim ---

export function serializePreferences(uid: string, prefs: CloudPreferencesPayload, includeExtras = true) {
  const safeTheme = VALID_THEMES.includes(prefs.theme) ? prefs.theme : 'light';
  const safeDesign: DesignStyle = VALID_DESIGNS.includes(prefs.designStyle) ? 'minimal' : 'minimal';
  const safePalette = VALID_PALETTES.includes(prefs.colorPalette) ? prefs.colorPalette : 'violet';
  const safeTextSize = VALID_TEXT_SIZES.includes(prefs.textSize) ? prefs.textSize : 'md';
  const safeFont = VALID_FONT_PRESETS.includes(prefs.fontPreset) ? prefs.fontPreset : 'outfit';
  const safeTtsVoice = VALID_TTS_VOICES.includes(prefs.ttsVoice)
    ? prefs.ttsVoice
    : DEFAULT_TTS_VOICE;
  const safeTtsRate = TTS_RATE_OPTIONS.includes(prefs.ttsRate)
    ? prefs.ttsRate
    : DEFAULT_TTS_RATE;
  const safeWidgetSize = VALID_TEXT_SIZES.includes(prefs.widgetTextSize)
    ? prefs.widgetTextSize
    : 'md';
  const ns = prefs.notificationSettings;
  const safeRefresh = VALID_AUTO_REFRESH.includes(ns.autoRefreshMinutes)
    ? ns.autoRefreshMinutes
    : 5;
  const safeBgInterval = VALID_BG_INTERVALS.includes(
    ns.backgroundIntervalMinutes as BackgroundIntervalMinutes
  )
    ? (ns.backgroundIntervalMinutes as BackgroundIntervalMinutes)
    : 30;

  const paletteJson = includeExtras ? encodeCloudPreferenceEnvelope(prefs) : undefined;
  const feedView = includeExtras ? decodeCloudFeedView(prefs.feedView) : undefined;
  return {
    ...(paletteJson !== undefined ? {personalPalettesJson:paletteJson} : {}),
    ...(feedView ? {feedView} : {}),
    ownerId: uid,
    theme: safeTheme,
    designStyle: safeDesign,
    colorPalette: safePalette,
    textSize: safeTextSize,
    fontPreset: safeFont,
    ttsVoice: clampStr(safeTtsVoice, 40, DEFAULT_TTS_VOICE),
    ttsDeviceVoiceUri: clampStr(prefs.ttsDeviceVoiceUri, 240, ''),
    ttsRate: safeTtsRate,
    widgetTextSize: safeWidgetSize,
    customCategories: clampStringList(prefs.customCategories, LIMITS.maxCustomCategories, 40),
    dismissedSiteIds: clampStringList(prefs.dismissedSiteIds, LIMITS.maxDismissedSites, 64),
    notifEnabled: ns.enabled !== false,
    notifTelegramPush: ns.telegramPushEnabled !== false,
    notifAutoRefreshMinutes: safeRefresh,
    notifBgEnabled: ns.backgroundEnabled !== false,
    notifBgIntervalMinutes: safeBgInterval,
    notifBgWifiOnly: ns.backgroundWifiOnly === true,
    notifTags: clampStringList(ns.tags, LIMITS.maxTags, 36, true),
    notifTelegramGlobalTags: clampStringList(
      ns.telegramGlobalTags,
      LIMITS.maxTags,
      36,
      true
    ),
    trackingEnabled: prefs.trackingEnabled !== false,
  };
}

export function deserializePreferences(raw: Record<string, unknown>): CloudPreferencesPayload {
  const theme = VALID_THEMES.includes(raw.theme as ThemeMode)
    ? (raw.theme as ThemeMode)
    : 'light';
  const designStyle: DesignStyle = VALID_DESIGNS.includes(raw.designStyle as DesignStyle)
    ? 'minimal'
    : 'minimal';
  const colorPalette = VALID_PALETTES.includes(raw.colorPalette as ColorPalette)
    ? (raw.colorPalette as ColorPalette)
    : 'violet';
  const textSize = VALID_TEXT_SIZES.includes(raw.textSize as TextSize)
    ? (raw.textSize as TextSize)
    : 'md';
  const fontPreset = VALID_FONT_PRESETS.includes(raw.fontPreset as FontPreset)
    ? (raw.fontPreset as FontPreset)
    : 'outfit';
  const ttsVoice = VALID_TTS_VOICES.includes(raw.ttsVoice as TtsVoiceId)
    ? (raw.ttsVoice as TtsVoiceId)
    : DEFAULT_TTS_VOICE;
  const ttsRate = TTS_RATE_OPTIONS.includes(raw.ttsRate as TtsRate)
    ? (raw.ttsRate as TtsRate)
    : DEFAULT_TTS_RATE;
  const widgetTextSize = VALID_TEXT_SIZES.includes(raw.widgetTextSize as WidgetTextSize)
    ? (raw.widgetTextSize as WidgetTextSize)
    : 'md';
  const autoRefreshMinutes = VALID_AUTO_REFRESH.includes(
    raw.notifAutoRefreshMinutes as AutoRefreshMinutes
  )
    ? (raw.notifAutoRefreshMinutes as AutoRefreshMinutes)
    : 5;
  const backgroundIntervalMinutes = VALID_BG_INTERVALS.includes(
    raw.notifBgIntervalMinutes as BackgroundIntervalMinutes
  )
    ? (raw.notifBgIntervalMinutes as BackgroundIntervalMinutes)
    : 30;

  return {
    ...decodeCloudToday(raw.personalPalettesJson),
    feedTags:decodeCloudFeedTags(raw.personalPalettesJson),
    reading:decodeCloudReading(raw.personalPalettesJson),
    personalPalettes: decodeCloudPalettes(raw.personalPalettesJson),
    feedView: decodeCloudFeedView(raw.feedView),
    theme,
    designStyle,
    colorPalette,
    textSize,
    fontPreset,
    ttsVoice,
    ttsDeviceVoiceUri: clampStr(raw.ttsDeviceVoiceUri, 240, ''),
    ttsRate,
    widgetTextSize,
    customCategories: clampStringList(raw.customCategories, LIMITS.maxCustomCategories, 40),
    dismissedSiteIds: clampStringList(raw.dismissedSiteIds, LIMITS.maxDismissedSites, 64),
    notificationSettings: {
      enabled: raw.notifEnabled !== false,
      telegramPushEnabled: raw.notifTelegramPush !== false,
      autoRefreshMinutes,
      backgroundEnabled: raw.notifBgEnabled !== false,
      backgroundIntervalMinutes,
      backgroundWifiOnly: raw.notifBgWifiOnly === true,
      tags: clampStringList(raw.notifTags, LIMITS.maxTags, 36, true),
      feedTags:decodeCloudFeedTags(raw.personalPalettesJson),
      telegramGlobalTags: clampStringList(
        raw.notifTelegramGlobalTags,
        LIMITS.maxTags,
        36,
        true
      ),
    },
    trackingEnabled: raw.trackingEnabled !== false,
  };
}

export function serializeFeed(uid: string, feed: FeedSource) {
  const safeId = feedDocId(feed);
  const safeUrl = canonicalFeedEndpoint(clampSafeUrl(feed.url, 1000, 'https://example.com/feed'));
  const safeSiteUrl = clampSafeUrl(feed.siteUrl, 1000, safeUrl);
  const safeAddedAt = clampStr(feed.addedAt, 64, '');
  return {
    docId: safeId,
    data: {
      ownerId: uid,
      feedId: safeId,
      name: clampStr(feed.name, 120, 'Sito RSS') || 'Sito RSS',
      url: safeUrl,
      siteUrl: safeSiteUrl,
      category: clampStr(feed.category, 40, 'Notizie') || 'Notizie',
      faviconUrl: clampSafeUrl(feed.faviconUrl, 1000, ''),
      enabled: feed.enabled !== false,
      ...(safeAddedAt ? { addedAt: safeAddedAt } : {}),
    },
  };
}

export function deserializeFeed(raw: Record<string, unknown>, fallbackId: string): FeedSource | null {
  const url = canonicalFeedEndpoint(clampSafeUrl(raw.url, 1000, ''));
  if (!url) return null;
  const addedAt = clampStr(raw.addedAt, 64, '');
  return {
    id: clampStr(raw.feedId, 128, fallbackId) || fallbackId,
    name: clampStr(raw.name, 120, 'Sito RSS') || 'Sito RSS',
    url,
    siteUrl: clampSafeUrl(raw.siteUrl, 1000, url) || url,
    category: clampStr(raw.category, 40, 'Notizie') || 'Notizie',
    faviconUrl: clampSafeUrl(raw.faviconUrl, 1000, ''),
    enabled: raw.enabled !== false,
    ...(addedAt ? { addedAt } : {}),
  };
}

export function serializeSavedArticle(uid: string, art: SavedArticle) {
  art=restrictArticle(art,true);
  const docId = savedDocId(art.articleKey);
  const safeLink = clampSafeUrl(art.link, 1200, '');
  if (!safeLink) return null;
  const safeReadMinutes =
    typeof art.readMinutes === 'number' && Number.isFinite(art.readMinutes)
      ? Math.max(1, Math.min(60, Math.round(art.readMinutes)))
      : 1;
  return {
    docId,
    data: {
      ownerId: uid,
      articleKey: clampStr(art.articleKey, 220, docId) || docId,
      feedId: clampStr(art.feedId, 128, ''),
      title: clampStr(art.title, 300, 'Articolo') || 'Articolo',
      link: safeLink,
      sourceName: clampStr(art.sourceName, 120, 'FeedMiao'),
      sourceUrl: clampSafeUrl(art.sourceUrl, 1200, safeLink),
      faviconUrl: clampSafeUrl(art.faviconUrl, 1000, ''),
      category: clampStr(art.category, 40, 'Generale'),
      author: clampStr(art.author, 80, ''),
      publishedAt: clampStr(art.publishedAt, 64, ''),
      excerpt: clampStr(art.excerpt, 320, ''),
      imageUrl: clampSafeUrl(art.imageUrl, 1000, ''),
      readMinutes: safeReadMinutes,
      savedAt: clampStr(art.savedAt, 64, new Date().toISOString()) || new Date().toISOString(),
    },
  };
}

export function deserializeSavedArticle(raw: Record<string, unknown>): SavedArticle | null {
  const link = clampSafeUrl(raw.link, 1200, '');
  const articleKey = clampStr(raw.articleKey, 220, '');
  const title = clampStr(raw.title, 300, '');
  if (!link || !articleKey || !title) return null;
  const readMinutes =
    typeof raw.readMinutes === 'number' && Number.isFinite(raw.readMinutes)
      ? Math.max(1, Math.min(60, Math.round(raw.readMinutes)))
      : 1;
  return restrictArticle({
    id: articleKey,
    articleKey,
    feedId: clampStr(raw.feedId, 128, ''),
    title,
    link,
    sourceName: clampStr(raw.sourceName, 120, 'FeedMiao'),
    sourceUrl: clampSafeUrl(raw.sourceUrl, 1200, link),
    faviconUrl: clampSafeUrl(raw.faviconUrl, 1000, ''),
    category: clampStr(raw.category, 40, 'Generale'),
    author: clampStr(raw.author, 80, ''),
    publishedAt: clampStr(raw.publishedAt, 64, ''),
    excerpt: clampStr(raw.excerpt, 320, ''),
    paragraphs: [],
    imageUrl: clampSafeUrl(raw.imageUrl, 1000, ''),
    readMinutes,
    savedAt: clampStr(raw.savedAt, 64, new Date().toISOString()) || new Date().toISOString(),
  },true);
}

export function serializeTelegramChannel(uid: string, ch: TelegramChannel) {
  const safeId = telegramDocId(ch).slice(0, 64);
  const username = clampStr(ch.username, 32, '').toLowerCase();
  if (username.length < 4) return null;
  return {
    docId: safeId,
    data: {
      ownerId: uid,
      channelId: safeId,
      username,
      name: clampStr(ch.name, 120, `@${username}`) || `@${username}`,
      description: clampStr(ch.description, 300, ''),
      avatarUrl: clampSafeUrl(ch.avatarUrl, 1000, ''),
      channelUrl: clampSafeUrl(ch.channelUrl, 200, `https://t.me/${username}`),
      category: clampStr(ch.category, 40, 'Telegram') || 'Telegram',
      tags: clampStringList(ch.tags, LIMITS.maxTelegramTags, 36, true),
      enabled: ch.enabled !== false,
      showInFeed: ch.showInFeed !== false,
      addedAt: clampStr(ch.addedAt, 64, new Date().toISOString()) || new Date().toISOString(),
    },
  };
}

export function deserializeTelegramChannel(raw: Record<string, unknown>): TelegramChannel | null {
  const username = clampStr(raw.username, 32, '').toLowerCase();
  if (username.length < 4) return null;
  return {
    id: `tg_${username}`,
    username,
    name: clampStr(raw.name, 120, `@${username}`) || `@${username}`,
    description: clampStr(raw.description, 300, ''),
    avatarUrl: clampSafeUrl(raw.avatarUrl, 1000, ''),
    channelUrl: clampSafeUrl(raw.channelUrl, 200, `https://t.me/${username}`),
    category: clampStr(raw.category, 40, 'Telegram') || 'Telegram',
    tags: clampStringList(raw.tags, LIMITS.maxTelegramTags, 36, true),
    enabled: raw.enabled !== false,
    showInFeed: raw.showInFeed !== false,
    addedAt: clampStr(raw.addedAt, 64, new Date().toISOString()) || new Date().toISOString(),
  };
}

function serializeHistoryPoints(history: AmazonPricePoint[]): Array<{
  price: number;
  recordedAt: string;
  source: 'auto' | 'manual';
}> {
  if (!Array.isArray(history)) return [];
  const out: Array<{ price: number; recordedAt: string; source: 'auto' | 'manual' }> = [];
  for (const pt of history.slice(-LIMITS.maxPriceHistory)) {
    const price = sanitizeOptionalPrice(pt?.price);
    if (price === null || price <= 0) continue;
    out.push({
      price,
      recordedAt: clampStr(pt?.recordedAt, 64, new Date().toISOString()),
      source: pt?.source === 'manual' ? 'manual' : 'auto',
    });
  }
  return out;
}

export function serializeAmazonProduct(uid: string, p: AmazonProduct) {
  const docId = amazonDocId(p.id);
  const safeUrl = clampSafeUrl(p.url, 1000, '');
  if (!safeUrl) return null;
  const currency = /^[A-Z]{3}$/.test(p.currency) ? p.currency : 'EUR';
  const availability = VALID_AVAIL.includes(p.availability) ? p.availability : 'unknown';
  return {
    docId,
    data: {
      ownerId: uid,
      productId: clampStr(p.id, 80, docId) || docId,
      asin: clampStr(p.asin, 16, ''),
      url: safeUrl,
      domain: clampStr(p.domain, 40, 'amazon.it') || 'amazon.it',
      title: clampStr(p.title, 260, 'Prodotto Amazon') || 'Prodotto Amazon',
      imageUrl: clampSafeUrl(p.imageUrl, 1000, ''),
      currency,
      currentPrice: sanitizeOptionalPrice(p.currentPrice),
      listPrice: sanitizeOptionalPrice(p.listPrice),
      targetPrice: sanitizeOptionalPrice(p.targetPrice),
      availability,
      notifyOnAnyDrop: p.notifyOnAnyDrop !== false,
      enabled: p.enabled !== false,
      hasUnreadDrop: Boolean(p.hasUnreadDrop),
      priceHistory: serializeHistoryPoints(p.priceHistory),
      addedAt: clampStr(p.addedAt, 64, new Date().toISOString()) || new Date().toISOString(),
      lastCheckedAt: p.lastCheckedAt ? clampStr(p.lastCheckedAt, 64, '') || null : null,
    },
  };
}

export function deserializeAmazonProduct(raw: Record<string, unknown>): AmazonProduct | null {
  const url = clampSafeUrl(raw.url, 1000, '');
  const productId = clampStr(raw.productId, 80, '');
  if (!url || !productId) return null;
  const currency =
    typeof raw.currency === 'string' && /^[A-Z]{3}$/.test(raw.currency)
      ? raw.currency
      : 'EUR';
  const availability = VALID_AVAIL.includes(raw.availability as (typeof VALID_AVAIL)[number])
    ? (raw.availability as AmazonProduct['availability'])
    : 'unknown';
  const rawHistory = Array.isArray(raw.priceHistory) ? raw.priceHistory : [];
  const priceHistory: AmazonPricePoint[] = [];
  for (const item of rawHistory.slice(-LIMITS.maxPriceHistory)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Partial<AmazonPricePoint>;
    const price = sanitizeOptionalPrice(rec.price);
    if (price === null || price <= 0) continue;
    priceHistory.push({
      price,
      recordedAt: clampStr(rec.recordedAt, 64, new Date().toISOString()),
      source: rec.source === 'manual' ? 'manual' : 'auto',
    });
  }
  return {
    id: productId,
    asin: clampStr(raw.asin, 16, ''),
    url,
    domain: clampStr(raw.domain, 40, 'amazon.it') || 'amazon.it',
    title: clampStr(raw.title, 260, 'Prodotto Amazon') || 'Prodotto Amazon',
    imageUrl: clampSafeUrl(raw.imageUrl, 1000, ''),
    currency,
    currentPrice: sanitizeOptionalPrice(raw.currentPrice),
    listPrice: sanitizeOptionalPrice(raw.listPrice),
    targetPrice: sanitizeOptionalPrice(raw.targetPrice),
    availability,
    notifyOnAnyDrop: raw.notifyOnAnyDrop !== false,
    enabled: raw.enabled !== false,
    hasUnreadDrop: Boolean(raw.hasUnreadDrop),
    priceHistory,
    addedAt: clampStr(raw.addedAt, 64, new Date().toISOString()) || new Date().toISOString(),
    lastCheckedAt:
      typeof raw.lastCheckedAt === 'string' && raw.lastCheckedAt
        ? raw.lastCheckedAt.slice(0, 64)
        : null,
    lastError: null,
  };
}

// --- Firestore Operations (all strictly wrapped with handleFirestoreError) ---

export async function ensureUserProfileDoc(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  const displayName = clampStr(user.displayName, 120, '');
  const photoUrl = clampSafeUrl(user.photoURL, 1000, '');

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        displayName,
        photoUrl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      if (existing.displayName !== displayName || existing.photoUrl !== photoUrl) {
        await updateDoc(ref, {
          displayName,
          photoUrl,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAllCloudData(uid: string): Promise<CloudSnapshotData> {
  const prefsPath = `users/${uid}/sync/preferences`;
  const tombstonesPath = `users/${uid}/sync/tombstones`;
  const feedsPath = `users/${uid}/feeds`;
  const savedPath = `users/${uid}/saved`;
  const telegramPath = `users/${uid}/telegram`;
  const amazonPath = `users/${uid}/amazon`;

  let preferences: CloudPreferencesPayload | null = null;
  let tombstones: CloudTombstones | null = null;
  const feeds: FeedSource[] = [];
  const savedArticles: SavedArticle[] = [];
  const telegramChannels: TelegramChannel[] = [];
  const amazonProducts: AmazonProduct[] = [];

  try {
    const snap = await getDoc(doc(db, 'users', uid, 'sync', 'preferences'));
    if (snap.exists()) {
      preferences = deserializePreferences(snap.data() as Record<string, unknown>);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, prefsPath);
  }

  try {
    const snap = await getDoc(doc(db, 'users', uid, 'sync', 'tombstones'));
    if (snap.exists()) {
      tombstones = deserializeTombstones(snap.data() as Record<string, unknown>);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, tombstonesPath);
  }

  try {
    const q = query(
      collection(db, 'users', uid, 'feeds'),
      where('ownerId', '==', uid),
      limit(LIMITS.maxFeeds)
    );
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const item = deserializeFeed(d.data() as Record<string, unknown>, d.id);
      if (item) feeds.push(item);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, feedsPath);
  }

  try {
    const q = query(
      collection(db, 'users', uid, 'saved'),
      where('ownerId', '==', uid),
      limit(LIMITS.maxSaved)
    );
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const item = deserializeSavedArticle(d.data() as Record<string, unknown>);
      if (item) savedArticles.push(item);
    });
    savedArticles.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, savedPath);
  }

  try {
    const q = query(
      collection(db, 'users', uid, 'telegram'),
      where('ownerId', '==', uid),
      limit(LIMITS.maxTelegram)
    );
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const item = deserializeTelegramChannel(d.data() as Record<string, unknown>);
      if (item) telegramChannels.push(item);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, telegramPath);
  }

  try {
    const q = query(
      collection(db, 'users', uid, 'amazon'),
      where('ownerId', '==', uid),
      limit(LIMITS.maxAmazon)
    );
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const item = deserializeAmazonProduct(d.data() as Record<string, unknown>);
      if (item) amazonProducts.push(item);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, amazonPath);
  }

  return { preferences, tombstones, feeds, savedArticles, telegramChannels, amazonProducts };
}

export async function writePreferencesToCloud(
  uid: string,
  prefs: CloudPreferencesPayload,
  existsAlready: boolean
): Promise<boolean> {
  const path = `users/${uid}/sync/preferences`;
  const ref = doc(db, 'users', uid, 'sync', 'preferences');
  const write = async (includeExtras: boolean) => {
    if(includeExtras&&prefs.reading){
      return runTransaction(db,async tx=>{
        const snap=await tx.get(ref);
        const remote=snap.exists()?decodeCloudReading(snap.data()?.personalPalettesJson):undefined;
        const reading=mergeReadingSync(remote,prefs.reading);
        const merged={...prefs,reading};
        const envelope=encodeCloudPreferenceEnvelope(merged);
        const serialized=serializePreferences(uid,merged,!!envelope);
        // Never overwrite an existing envelope with a truncated history.
        if(snap.exists()){const {ownerId:_ignored,...mutable}=serialized;tx.update(ref,{...mutable,updatedAt:serverTimestamp()});}
        else tx.set(ref,{...serialized,updatedAt:serverTimestamp()});
        return envelope!==undefined&&(decodeCloudReading(envelope)?.sessions.length??0)===(reading?.sessions.length??0);
      });
    }
    const serialized = serializePreferences(uid, prefs, includeExtras);
    if (existsAlready) {
      const { ownerId: _ignored, ...mutableFields } = serialized;
      await updateDoc(ref, { ...mutableFields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...serialized, updatedAt: serverTimestamp() });
    }
    return true;
  };
  try {
    try {
      const ok=await write(true);
      return ok&&(!(prefs.personalPalettes||prefs.dashboard||prefs.weather||prefs.reading||prefs.feedTags!==undefined) || encodeCloudPreferenceEnvelope(prefs)!==undefined);
    } catch (error) {
      // Older deployed rules reject the additional fields. Preserve basic sync
      // and the local extras until the updated rules are deployed.
      if (!(error && typeof error==='object' && 'code' in error && error.code==='permission-denied') ||
          (!prefs.personalPalettes && !prefs.feedView && !prefs.dashboard && !prefs.weather && !prefs.reading && prefs.feedTags===undefined)) throw error;
      await write(false);
      return false;
    }
  } catch (error) {
    handleFirestoreError(error, existsAlready ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function writeTombstonesToCloud(
  uid: string,
  tombstones: CloudTombstones,
  existsAlready: boolean
): Promise<void> {
  const path = `users/${uid}/sync/tombstones`;
  const ref = doc(db, 'users', uid, 'sync', 'tombstones');
  const serialized = serializeTombstones(uid, tombstones);
  try {
    if (existsAlready) {
      const { ownerId: _ignored, ...mutableFields } = serialized;
      await updateDoc(ref, { ...mutableFields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...serialized, updatedAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, existsAlready ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export interface SyncCollectionDiffResult {
  nextSigs: Map<string, string>;
  deletedDocIds: string[];
}

export async function syncCollectionDiff(
  uid: string,
  collectionName: SyncCollectionName,
  nextDocs: Map<string, { sig: string; data: Record<string, unknown>; immutableKeys: string[] }>,
  prevSigs: Map<string, string>
): Promise<SyncCollectionDiffResult> {
  const basePath = `users/${uid}/${collectionName}`;
  const upserts: Array<{
    docId: string;
    isUpdate: boolean;
    data: Record<string, unknown>;
    immutableKeys: string[];
  }> = [];
  const deletes: string[] = [];

  for (const [docId, entry] of nextDocs.entries()) {
    const prev = prevSigs.get(docId);
    if (prev === entry.sig) continue;
    upserts.push({
      docId,
      isUpdate: prev !== undefined,
      data: entry.data,
      immutableKeys: entry.immutableKeys,
    });
  }

  for (const docId of prevSigs.keys()) {
    if (!nextDocs.has(docId)) {
      deletes.push(docId);
    }
  }

  if (upserts.length === 0 && deletes.length === 0) {
    return { nextSigs: new Map(prevSigs), deletedDocIds: [] };
  }

  // Commit in safe batches (Firestore max 500 ops/batch; use 150)
  const allOps: Array<
    | { kind: 'upsert'; item: (typeof upserts)[number] }
    | { kind: 'delete'; docId: string }
  > = [
    ...upserts.map((item) => ({ kind: 'upsert' as const, item })),
    ...deletes.map((docId) => ({ kind: 'delete' as const, docId })),
  ];

  const CHUNK_SIZE = 150;
  for (let i = 0; i < allOps.length; i += CHUNK_SIZE) {
    const chunk = allOps.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.kind === 'delete') {
        batch.delete(doc(db, 'users', uid, collectionName, op.docId));
      } else if (op.item.isUpdate) {
        const updateData: Record<string, unknown> = { ...op.item.data };
        for (const k of op.item.immutableKeys) {
          delete updateData[k];
        }
        batch.update(doc(db, 'users', uid, collectionName, op.item.docId), {
          ...updateData,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'users', uid, collectionName, op.item.docId), {
          ...op.item.data,
          updatedAt: serverTimestamp(),
        });
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      // Fallback single-doc delete retry isn't needed; report rich context directly.
      handleFirestoreError(error, OperationType.WRITE, basePath);
    }
  }

  const nextSigs = new Map<string, string>();
  for (const [docId, entry] of nextDocs.entries()) {
    nextSigs.set(docId, entry.sig);
  }
  return { nextSigs, deletedDocIds: deletes };
}

export function subscribeCloudSync(
  uid: string,
  callbacks: {
    onPreferences: (prefs: CloudPreferencesPayload | null) => void;
    onTombstones: (tombstones: CloudTombstones | null) => void;
    onFeeds: (feeds: FeedSource[]) => void;
    onSaved: (items: SavedArticle[]) => void;
    onTelegram: (channels: TelegramChannel[]) => void;
    onAmazon: (products: AmazonProduct[]) => void;
    onError: (error: Error) => void;
  }
): () => void {
  const unsubs: Array<() => void> = [];

  const handleErr = (op: OperationType, path: string) => (err: unknown) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid, 'sync', 'preferences'),
      (snap) => {
        if (!snap.exists()) {
          callbacks.onPreferences(null);
          return;
        }
        callbacks.onPreferences(deserializePreferences(snap.data() as Record<string, unknown>));
      },
      handleErr(OperationType.GET, `users/${uid}/sync/preferences`)
    )
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid, 'sync', 'tombstones'),
      (snap) => {
        if (!snap.exists()) {
          callbacks.onTombstones(null);
          return;
        }
        callbacks.onTombstones(deserializeTombstones(snap.data() as Record<string, unknown>));
      },
      handleErr(OperationType.GET, `users/${uid}/sync/tombstones`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', uid, 'feeds'),
        where('ownerId', '==', uid),
        limit(LIMITS.maxFeeds)
      ),
      (snap) => {
        const list: FeedSource[] = [];
        snap.forEach((d) => {
          const item = deserializeFeed(d.data() as Record<string, unknown>, d.id);
          if (item) list.push(item);
        });
        callbacks.onFeeds(list);
      },
      handleErr(OperationType.LIST, `users/${uid}/feeds`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', uid, 'saved'),
        where('ownerId', '==', uid),
        limit(LIMITS.maxSaved)
      ),
      (snap) => {
        const list: SavedArticle[] = [];
        snap.forEach((d) => {
          const item = deserializeSavedArticle(d.data() as Record<string, unknown>);
          if (item) list.push(item);
        });
        list.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
        callbacks.onSaved(list);
      },
      handleErr(OperationType.LIST, `users/${uid}/saved`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', uid, 'telegram'),
        where('ownerId', '==', uid),
        limit(LIMITS.maxTelegram)
      ),
      (snap) => {
        const list: TelegramChannel[] = [];
        snap.forEach((d) => {
          const item = deserializeTelegramChannel(d.data() as Record<string, unknown>);
          if (item) list.push(item);
        });
        callbacks.onTelegram(list);
      },
      handleErr(OperationType.LIST, `users/${uid}/telegram`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', uid, 'amazon'),
        where('ownerId', '==', uid),
        limit(LIMITS.maxAmazon)
      ),
      (snap) => {
        const list: AmazonProduct[] = [];
        snap.forEach((d) => {
          const item = deserializeAmazonProduct(d.data() as Record<string, unknown>);
          if (item) list.push(item);
        });
        callbacks.onAmazon(list);
      },
      handleErr(OperationType.LIST, `users/${uid}/amazon`)
    )
  );

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

async function deleteQueryInBatches(
  buildQuery: () => ReturnType<typeof query>,
  path: string
): Promise<void> {
  const BATCH_LIMIT = 150;
  for (let round = 0; round < 20; round += 1) {
    let snap;
    try {
      snap = await getDocs(buildQuery());
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
    if (snap.empty) {
      return;
    }
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += BATCH_LIMIT) {
      const batch = writeBatch(db);
      for (const d of docs.slice(i, i + BATCH_LIMIT)) {
        batch.delete(d.ref);
      }
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, path);
      }
    }
    if (docs.length < BATCH_LIMIT) {
      return;
    }
  }
}

export async function deleteAllUserCloudData(uid: string): Promise<void> {
  if (!uid || !SAFE_ID_RE.test(uid)) {
    throw new Error('Identificativo utente non valido.');
  }

  // Delete all subcollections owned by the user first while still authenticated
  const subcollections: SyncCollectionName[] = ['feeds', 'saved', 'telegram', 'amazon'];
  for (const col of subcollections) {
    const colPath = `users/${uid}/${col}`;
    await deleteQueryInBatches(
      () =>
        query(
          collection(db, 'users', uid, col),
          where('ownerId', '==', uid),
          limit(150)
        ),
      colPath
    );
  }

  // Delete sync documents (preferences & tombstones)
  for (const docId of ['preferences', 'tombstones', 'quest', 'devices'] as const) {
    const syncPath = `users/${uid}/sync/${docId}`;
    try {
      await deleteDoc(doc(db, 'users', uid, 'sync', docId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, syncPath);
    }
  }

  // Delete bug reports submitted by this user (authorized by updated firestore.rules)
  await deleteQueryInBatches(
    () =>
      query(
        collection(db, 'bugReports'),
        where('reporterUid', '==', uid),
        limit(150)
      ),
    'bugReports'
  );

  // Finally delete the user profile root document
  const profilePath = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, profilePath);
  }
}

export function clearAllLocalAppData(): void {
  if (typeof window === 'undefined') return;
  void saveContribution({...DEFAULT_CONTRIBUTION,decided:true});
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && (key.startsWith('feedmiao_') || key.startsWith('sfoglia_') || key === 'feedmiao-github-repo-v1' || key === 'feedmiao-update-check-v1' || key === 'feedmiao-quest-profile-v1' || key === 'feedmiao-preview-297')) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage removal errors
  }

  try {
    const win = window as unknown as {
      SfogliaNative?: { clearLocalNativeData?: () => boolean };
    };
    win.SfogliaNative?.clearLocalNativeData?.();
  } catch {
    // Ignore native cleanup errors
  }
}

