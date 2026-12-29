import {useSyncExternalStore} from 'react';
import type {
  AutoRefreshMinutes,
  BackgroundIntervalMinutes,
  NotificationSettings,
} from './notifications';

export type PowerProfileId = 'saver' | 'balanced' | 'reactive';
export type ImageLoadingMode = 'always' | 'wifi-only' | 'on-demand';
export type NetworkTransport = 'wifi' | 'cellular' | 'ethernet' | 'offline' | 'unknown';

export interface PerformancePreferences {
  profile: PowerProfileId;
  imageLoadingMode: ImageLoadingMode;
}

export interface PowerProfileDefinition {
  id: PowerProfileId;
  label: string;
  tagline: string;
  behavior: string;
  autoRefreshMinutes: AutoRefreshMinutes;
  backgroundEnabled: boolean;
  backgroundIntervalMinutes: BackgroundIntervalMinutes;
  backgroundWifiOnly: boolean;
  imageLoadingMode: ImageLoadingMode;
}

export const POWER_PROFILES: readonly PowerProfileDefinition[] = [
  {
    id: 'saver',
    label: 'Risparmio',
    tagline: 'Massima autonomia',
    behavior: 'Controlli ogni 60 min (solo Wi-Fi) e immagini scaricate solo su richiesta.',
    autoRefreshMinutes: 0,
    backgroundEnabled: true,
    backgroundIntervalMinutes: 60,
    backgroundWifiOnly: true,
    imageLoadingMode: 'on-demand',
  },
  {
    id: 'balanced',
    label: 'Bilanciato',
    tagline: 'Consigliato',
    behavior: 'Controlli ogni 30 min e immagini automatiche su Wi-Fi, su richiesta in rete mobile.',
    autoRefreshMinutes: 10,
    backgroundEnabled: true,
    backgroundIntervalMinutes: 30,
    backgroundWifiOnly: false,
    imageLoadingMode: 'wifi-only',
  },
  {
    id: 'reactive',
    label: 'Reattivo',
    tagline: 'Aggiornamenti rapidi',
    behavior: 'Controlli ogni 15 min (limite minimo Android) e immagini sempre pronte.',
    autoRefreshMinutes: 5,
    backgroundEnabled: true,
    backgroundIntervalMinutes: 15,
    backgroundWifiOnly: false,
    imageLoadingMode: 'always',
  },
] as const;

export const IMAGE_LOADING_OPTIONS: ReadonlyArray<{
  id: ImageLoadingMode;
  label: string;
  description: string;
}> = [
  {
    id: 'always',
    label: 'Sempre',
    description: 'Carica automaticamente le immagini su Wi-Fi e rete mobile.',
  },
  {
    id: 'wifi-only',
    label: 'Solo su Wi-Fi',
    description: 'Automatico su Wi-Fi; in rete mobile o con risparmio dati tocchi per caricare.',
  },
  {
    id: 'on-demand',
    label: 'Su richiesta',
    description: 'Non scarica immagini nei feed finché non tocchi la miniatura.',
  },
];

export interface NetworkConnectionSummary {
  online: boolean;
  isMetered: boolean;
  transport: NetworkTransport;
  saveData: boolean;
}

export interface PowerDiagnostics {
  isAndroidNative: boolean;
  androidSdkInt: number | null;
  deviceLabel: string;
  jobScheduled: boolean;
  scheduleSignature: string;
  lastBgRunMs: number;
  lastBgSuccessMs: number;
  lastBgStatus: 'ok' | 'skipped_battery_saver' | 'skipped_network' | 'skipped_notifications' | 'error' | 'partial' | 'interrupted' | 'running' | 'no_work' | 'never';
  lastBgReason?: string;
  lastBgDurationMs?: number;
  lastBgSuccessCount?: number;
  lastBgFailureCount?: number;
  ignoringBatteryOptimizations: boolean | null;
  powerSaveMode: boolean | null;
  backgroundRestricted: boolean | null;
  appStandbyBucket: number | null;
  notificationsAllowed: boolean | null;
  network: NetworkConnectionSummary;
}

export interface CacheUsageSummary {
  totalBytes: number;
  telegramPostsBytes: number;
  youtubeVideosBytes: number;
  miscCacheBytes: number;
  preservedSavedBytes: number;
  preservedOfflineArchiveBytes: number;
  hasNativeWebCache: boolean;
}

export interface ClearCacheResult {
  freedBytes: number;
  clearedNativeWebCache: boolean;
  clearedBrowserCacheStorage: boolean;
}

const LS_PERFORMANCE_PREFS_KEY = 'feedmiao_performance_prefs_v1';

// Disposable caches ONLY — NEVER includes saved articles, offline archive, annotations, feeds, channels, or Amazon products.
export const SAFE_CACHE_STORAGE_KEYS = [
  'feedmiao_telegram_posts_v1',
  'feedmiao_youtube_videos_cache_v1',
  'feedmiao-update-check-v1',
  'sfoglia_error_logs_v1',
] as const;

export const PROTECTED_USER_STORAGE_KEYS = [
  'feedmiao_personal_palettes_v1',
  'feedmiao_feed_view_v1',
  'feedmiao_saved_articles_v1',
  'feedmiao_article_archive_v1',
  'feedmiao_article_annotations_v1',
  'feedmiao_saved_collections_v1',
] as const;

export const DEFAULT_PERFORMANCE_PREFS: PerformancePreferences = {
  profile: 'balanced',
  imageLoadingMode: 'wifi-only',
};

interface SfogliaPowerBridgeGlobal {
  SfogliaNative?: {
    getPowerDiagnostics?: () => string;
    clearWebCache?: () => boolean;
    openBatterySettings?: () => boolean;
    openAppDetailsSettings?: () => boolean;
  };
}

interface NavigatorConnectionLike {
  type?: string;
  effectiveType?: string;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

const listeners = new Set<() => void>();

function notifyPerfListeners(): void {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  }
}

export function subscribePerformancePrefs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPowerProfileDefinition(profile: PowerProfileId): PowerProfileDefinition {
  return POWER_PROFILES.find((p) => p.id === profile) ?? POWER_PROFILES[1];
}

export function loadPerformancePrefs(): PerformancePreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_PERFORMANCE_PREFS };
  try {
    const raw = window.localStorage.getItem(LS_PERFORMANCE_PREFS_KEY);
    if (!raw) return { ...DEFAULT_PERFORMANCE_PREFS };
    const parsed = JSON.parse(raw) as Partial<PerformancePreferences>;
    const profile: PowerProfileId =
      parsed.profile === 'saver' || parsed.profile === 'balanced' || parsed.profile === 'reactive'
        ? parsed.profile
        : DEFAULT_PERFORMANCE_PREFS.profile;
    const imageLoadingMode: ImageLoadingMode =
      parsed.imageLoadingMode === 'always' ||
      parsed.imageLoadingMode === 'wifi-only' ||
      parsed.imageLoadingMode === 'on-demand'
        ? parsed.imageLoadingMode
        : getPowerProfileDefinition(profile).imageLoadingMode;
    return { profile, imageLoadingMode };
  } catch {
    return { ...DEFAULT_PERFORMANCE_PREFS };
  }
}

export function savePerformancePrefs(next: PerformancePreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LS_PERFORMANCE_PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota errors
  }
  notifyPerfListeners();
}

export function applyPowerProfileToNotificationSettings(
  current: NotificationSettings,
  profileId: PowerProfileId
): NotificationSettings {
  const def = getPowerProfileDefinition(profileId);
  return {
    ...current,
    autoRefreshMinutes: def.autoRefreshMinutes,
    backgroundEnabled: def.backgroundEnabled,
    backgroundIntervalMinutes: def.backgroundIntervalMinutes,
    backgroundWifiOnly: def.backgroundWifiOnly,
  };
}

export function detectMatchingPowerProfile(
  notif: NotificationSettings,
  imageMode: ImageLoadingMode
): PowerProfileId | null {
  for (const def of POWER_PROFILES) {
    if (
      (notif.backgroundEnabled ?? true) === def.backgroundEnabled &&
      (notif.backgroundIntervalMinutes ?? 30) === def.backgroundIntervalMinutes &&
      (notif.backgroundWifiOnly ?? false) === def.backgroundWifiOnly &&
      notif.autoRefreshMinutes === def.autoRefreshMinutes &&
      imageMode === def.imageLoadingMode
    ) {
      return def.id;
    }
  }
  return null;
}

export function getBrowserNetworkSummary(): NetworkConnectionSummary {
  if (typeof navigator === 'undefined') {
    return { online: true, isMetered: false, transport: 'unknown', saveData: false };
  }
  const online = navigator.onLine !== false;
  if (!online) {
    return { online: false, isMetered: true, transport: 'offline', saveData: false };
  }
  const conn = (navigator as unknown as { connection?: NavigatorConnectionLike }).connection;
  const saveData = Boolean(conn?.saveData);
  const rawType = (conn?.type || '').toLowerCase();
  if (rawType === 'wifi') {
    return { online: true, isMetered: saveData, transport: 'wifi', saveData };
  }
  if (rawType === 'ethernet') {
    return { online: true, isMetered: saveData, transport: 'ethernet', saveData };
  }
  if (rawType === 'cellular' || rawType === 'wimax') {
    return { online: true, isMetered: true, transport: 'cellular', saveData };
  }
  return {
    online: true,
    isMetered: saveData,
    transport: 'unknown',
    saveData,
  };
}

export function shouldAutoLoadImages(
  mode: ImageLoadingMode,
  network: NetworkConnectionSummary
): boolean {
  if (!network.online) return false;
  if (mode === 'on-demand') return false;
  if (mode === 'always') return true;
  // 'wifi-only': defer when metered, cellular, or OS Save-Data is active
  if (network.saveData || network.isMetered || network.transport === 'cellular') {
    return false;
  }
  return true;
}

function readNativeDiagnosticsRaw(): Partial<PowerDiagnostics> & {
  isMeteredNetwork?: boolean;
  networkTransport?: NetworkTransport;
} | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as SfogliaPowerBridgeGlobal;
  if (typeof win.SfogliaNative?.getPowerDiagnostics !== 'function') return null;
  try {
    const raw = win.SfogliaNative.getPowerDiagnostics();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;
    const transportRaw = String(parsed.networkTransport || 'unknown');
    const transport: NetworkTransport =
      transportRaw === 'wifi' ||
      transportRaw === 'cellular' ||
      transportRaw === 'ethernet' ||
      transportRaw === 'offline'
        ? transportRaw
        : 'unknown';
    const statusRaw = String(parsed.lastBgStatus || 'never');
    const lastBgStatus: PowerDiagnostics['lastBgStatus'] =
      statusRaw === 'ok' ||
      statusRaw === 'skipped_battery_saver' ||
      statusRaw === 'skipped_network' ||
      statusRaw === 'skipped_notifications' ||
      statusRaw === 'error' || statusRaw === 'partial' || statusRaw === 'interrupted' || statusRaw === 'running' || statusRaw === 'no_work'
        ? statusRaw
        : 'never';

    return {
      isAndroidNative: true,
      androidSdkInt:
        typeof parsed.androidSdkInt === 'number' ? parsed.androidSdkInt : null,
      deviceLabel: typeof parsed.deviceLabel === 'string' ? parsed.deviceLabel : 'Android',
      jobScheduled: parsed.jobScheduled === true,
      scheduleSignature:
        typeof parsed.scheduleSignature === 'string' ? parsed.scheduleSignature : 'off',
      lastBgRunMs: typeof parsed.lastBgRunMs === 'number' ? parsed.lastBgRunMs : 0,
      lastBgSuccessMs:
        typeof parsed.lastBgSuccessMs === 'number' ? parsed.lastBgSuccessMs : 0,
      lastBgStatus,
      lastBgReason: typeof parsed.lastBgReason==='string' && /^(foreground_resumed|process_ended|source_cooldown|android_stop(?:_[0-9]{1,3})?)$/.test(parsed.lastBgReason)?parsed.lastBgReason:undefined,
      lastBgDurationMs: typeof parsed.lastBgDurationMs==='number' && parsed.lastBgDurationMs>=0 ? parsed.lastBgDurationMs : undefined,
      lastBgSuccessCount: typeof parsed.lastBgSuccessCount==='number' && parsed.lastBgSuccessCount>=0 ? parsed.lastBgSuccessCount : undefined,
      lastBgFailureCount: typeof parsed.lastBgFailureCount==='number' && parsed.lastBgFailureCount>=0 ? parsed.lastBgFailureCount : undefined,
      ignoringBatteryOptimizations:
        typeof parsed.ignoringBatteryOptimizations === 'boolean'
          ? parsed.ignoringBatteryOptimizations
          : null,
      powerSaveMode:
        typeof parsed.powerSaveMode === 'boolean' ? parsed.powerSaveMode : null,
      backgroundRestricted:
        typeof parsed.backgroundRestricted === 'boolean'
          ? parsed.backgroundRestricted
          : null,
      appStandbyBucket:
        typeof parsed.appStandbyBucket === 'number' && parsed.appStandbyBucket > 0
          ? parsed.appStandbyBucket
          : null,
      notificationsAllowed:
        typeof parsed.notificationsAllowed === 'boolean'
          ? parsed.notificationsAllowed
          : null,
      isMeteredNetwork:
        typeof parsed.isMeteredNetwork === 'boolean' ? parsed.isMeteredNetwork : undefined,
      networkTransport: transport,
    };
  } catch {
    return null;
  }
}

export function readPowerDiagnostics(): PowerDiagnostics {
  const browserNet = getBrowserNetworkSummary();
  const native = readNativeDiagnosticsRaw();

  if (native && native.isAndroidNative) {
    const transport = native.networkTransport ?? browserNet.transport;
    const online = transport !== 'offline' && browserNet.online;
    const isMetered =
      typeof native.isMeteredNetwork === 'boolean'
        ? native.isMeteredNetwork || browserNet.saveData
        : browserNet.isMetered;

    return {
      isAndroidNative: true,
      androidSdkInt: native.androidSdkInt ?? null,
      deviceLabel: native.deviceLabel || 'Android',
      jobScheduled: native.jobScheduled === true,
      scheduleSignature: native.scheduleSignature || 'off',
      lastBgRunMs: native.lastBgRunMs ?? 0,
      lastBgSuccessMs: native.lastBgSuccessMs ?? 0,
      lastBgStatus: native.lastBgStatus ?? 'never',
      lastBgReason:native.lastBgReason,
      lastBgDurationMs:native.lastBgDurationMs,
      lastBgSuccessCount:native.lastBgSuccessCount,
      lastBgFailureCount:native.lastBgFailureCount,
      ignoringBatteryOptimizations: native.ignoringBatteryOptimizations ?? null,
      powerSaveMode: native.powerSaveMode ?? null,
      backgroundRestricted: native.backgroundRestricted ?? null,
      appStandbyBucket: native.appStandbyBucket ?? null,
      notificationsAllowed: native.notificationsAllowed ?? null,
      network: {
        online,
        isMetered,
        transport,
        saveData: browserNet.saveData,
      },
    };
  }

  return {
    isAndroidNative: false,
    androidSdkInt: null,
    deviceLabel: 'Browser / Desktop',
    jobScheduled: false,
    scheduleSignature: 'web',
    lastBgRunMs: 0,
    lastBgSuccessMs: 0,
    lastBgStatus: 'never',
    ignoringBatteryOptimizations: null,
    powerSaveMode: null,
    backgroundRestricted: null,
    appStandbyBucket: null,
    notificationsAllowed:
      typeof Notification !== 'undefined' ? Notification.permission === 'granted' : null,
    network: browserNet,
  };
}

export function openAndroidBatterySettings(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as SfogliaPowerBridgeGlobal;
  if (typeof win.SfogliaNative?.openBatterySettings === 'function') {
    try {
      return Boolean(win.SfogliaNative.openBatterySettings());
    } catch {
      return false;
    }
  }
  return false;
}

export function openAndroidAppDetailsSettings(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as SfogliaPowerBridgeGlobal;
  if (typeof win.SfogliaNative?.openAppDetailsSettings === 'function') {
    try {
      return Boolean(win.SfogliaNative.openAppDetailsSettings());
    } catch {
      return false;
    }
  }
  return openAndroidBatterySettings();
}

export function describeStandbyBucketIt(bucket: number | null): {
  label: string;
  severity: 'ok' | 'warn' | 'bad';
  hint: string;
} {
  if (bucket === null) {
    return {
      label: 'Non rilevabile',
      severity: 'ok',
      hint: 'Disponibile su Android 9 o versioni successive.',
    };
  }
  if (bucket <= 10) {
    return {
      label: 'Attiva',
      severity: 'ok',
      hint: 'Android esegue i controlli in background senza ritardi aggiuntivi.',
    };
  }
  if (bucket <= 20) {
    return {
      label: 'Uso quotidiano',
      severity: 'ok',
      hint: 'Controlli regolari con gestione energetica bilanciata.',
    };
  }
  if (bucket <= 30) {
    return {
      label: 'Frequente',
      severity: 'warn',
      hint: 'Android può raggruppare i controlli in finestre leggermente più lunghe.',
    };
  }
  if (bucket <= 40) {
    return {
      label: 'Raro',
      severity: 'warn',
      hint: 'Il sistema limita spesso i risvegli in background: consenti la batteria senza restrizioni.',
    };
  }
  return {
    label: 'Con restrizioni',
    severity: 'bad',
    hint: 'Android sta bloccando quasi del tutto l’attività in background di FeedMiao.',
  };
}

export function formatItalianDateTime(isoOrMs: string | number | null | undefined): string {
  if (!isoOrMs) return 'Mai';
  const date = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(date.getTime())) return 'Mai';
  try {
    return new Intl.DateTimeFormat('it-IT', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

function measureStorageKeyBytes(key: string): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? raw.length * 2 : 0;
  } catch {
    return 0;
  }
}

export function getCacheUsageSummary(): CacheUsageSummary {
  const telegramPostsBytes = measureStorageKeyBytes('feedmiao_telegram_posts_v1');
  const youtubeVideosBytes = measureStorageKeyBytes('feedmiao_youtube_videos_cache_v1');
  const miscCacheBytes =
    measureStorageKeyBytes('feedmiao-update-check-v1') +
    measureStorageKeyBytes('sfoglia_error_logs_v1');
  const preservedSavedBytes =
    measureStorageKeyBytes('feedmiao_saved_articles_v1') +
    measureStorageKeyBytes('feedmiao_article_annotations_v1') +
    measureStorageKeyBytes('feedmiao_saved_collections_v1');
  const preservedOfflineArchiveBytes = measureStorageKeyBytes('feedmiao_article_archive_v1');
  const win = typeof window !== 'undefined'
    ? (window as unknown as SfogliaPowerBridgeGlobal)
    : null;

  return {
    totalBytes: telegramPostsBytes + youtubeVideosBytes + miscCacheBytes,
    telegramPostsBytes,
    youtubeVideosBytes,
    miscCacheBytes,
    preservedSavedBytes,
    preservedOfflineArchiveBytes,
    hasNativeWebCache: typeof win?.SfogliaNative?.clearWebCache === 'function',
  };
}

export async function clearSafeCaches(): Promise<ClearCacheResult> {
  let freedBytes = 0;
  if (typeof window !== 'undefined') {
    for (const key of SAFE_CACHE_STORAGE_KEYS) {
      freedBytes += measureStorageKeyBytes(key);
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore storage error
      }
    }
  }

  let clearedNativeWebCache = false;
  if (typeof window !== 'undefined') {
    const win = window as unknown as SfogliaPowerBridgeGlobal;
    if (typeof win.SfogliaNative?.clearWebCache === 'function') {
      try {
        clearedNativeWebCache = Boolean(win.SfogliaNative.clearWebCache());
      } catch {
        clearedNativeWebCache = false;
      }
    }
  }

  let clearedBrowserCacheStorage = false;
  if (typeof window !== 'undefined' && 'caches' in window && window.caches) {
    try {
      const names = await window.caches.keys();
      for (const name of names) {
        // Preserve any static app shell precache if named workbox/precache; clear runtime/image caches
        if (/precache|workbox-precache/i.test(name)) continue;
        const deleted = await window.caches.delete(name);
        if (deleted) clearedBrowserCacheStorage = true;
      }
    } catch {
      // Ignore CacheStorage errors
    }
  }

  notifyPerfListeners();
  return {
    freedBytes,
    clearedNativeWebCache,
    clearedBrowserCacheStorage,
  };
}

type ImagePolicy = {mode:ImageLoadingMode;autoLoad:boolean;network:NetworkConnectionSummary};
const serverPolicy:ImagePolicy={mode:DEFAULT_PERFORMANCE_PREFS.imageLoadingMode,autoLoad:false,network:{online:false,isMetered:false,transport:'unknown',saveData:false}};
let livePolicy:ImagePolicy|null=null;
const policySubscribers=new Set<()=>void>();
let stopPolicyListeners:(()=>void)|null=null;
function readImagePolicy():ImagePolicy {
  const mode=loadPerformancePrefs().imageLoadingMode;
  const network=readPowerDiagnostics().network;
  return {mode,network,autoLoad:shouldAutoLoadImages(mode,network)};
}
function getPolicy():ImagePolicy {
  if(typeof window==='undefined')return serverPolicy;
  return livePolicy??(livePolicy=readImagePolicy());
}
function refreshPolicy() {
  const next=readImagePolicy();
  if(livePolicy&&livePolicy.mode===next.mode&&livePolicy.autoLoad===next.autoLoad&&livePolicy.network.online===next.network.online&&livePolicy.network.isMetered===next.network.isMetered&&livePolicy.network.transport===next.network.transport&&livePolicy.network.saveData===next.network.saveData)return;
  livePolicy=next;
  for(const notify of policySubscribers)notify();
}
function subscribePolicy(notify:()=>void):()=>void {
  policySubscribers.add(notify);
  if(!stopPolicyListeners&&typeof window!=='undefined'){
    const unsub=subscribePerformancePrefs(refreshPolicy);
    const onVisible=()=>{if(document.visibilityState==='visible')refreshPolicy();};
    window.addEventListener('online',refreshPolicy);
    window.addEventListener('offline',refreshPolicy);
    window.addEventListener('focus',refreshPolicy);
    document.addEventListener('visibilitychange',onVisible);
    const conn=(navigator as unknown as {connection?:NavigatorConnectionLike}).connection;
    conn?.addEventListener?.('change',refreshPolicy);
    stopPolicyListeners=()=>{
      unsub();
      window.removeEventListener('online',refreshPolicy);
      window.removeEventListener('offline',refreshPolicy);
      window.removeEventListener('focus',refreshPolicy);
      document.removeEventListener('visibilitychange',onVisible);
      conn?.removeEventListener?.('change',refreshPolicy);
    };
    refreshPolicy();
  }
  return ()=>{
    policySubscribers.delete(notify);
    if(!policySubscribers.size){stopPolicyListeners?.();stopPolicyListeners=null;livePolicy=null;}
  };
}
export function useImageLoadingPolicy():ImagePolicy {
  return useSyncExternalStore(subscribePolicy,getPolicy,()=>serverPolicy);
}
