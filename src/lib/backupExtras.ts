import {loadWeatherPlace,decodeWeatherPlace,saveWeatherPlace} from './miaoWeather.ts';
import {loadPersonalPalettes,mergePersonalPalettes,savePersonalPalettes} from './customPalettes.ts';
import {loadFeedView,sanitizeFeedView,saveFeedView} from './feedViewPrefs.ts';
import { loadDashboardPrefs, saveDashboardPrefs, sanitizeDashboardPrefs } from './dashboardPrefs.ts';
import { loadGesturePreferences, saveGesturePreferences, loadHiddenArticleKeys, saveHiddenArticleKeys, sanitizeHiddenKeys } from './articleGestures.ts';
import { loadAmoledEnabled, loadFeedDensity, saveAmoledEnabled, saveFeedDensity } from './settingsPrefs.ts';
import { loadPerformancePrefs, savePerformancePrefs } from './performancePrefs.ts';
import { readWidgetConfig, sanitizeWidgetConfig, writeWidgetConfig } from './widgetSettings.ts';
import {
  loadDigestSettings, loadGroupDuplicates, loadMutedKeywords, loadReadArticleKeys,
  normalizeFilterKeyword, saveDigestSettings, saveGroupDuplicates, saveMutedKeywords, saveReadArticleKeys,
} from './readerTools.ts';
import {
  loadArticleAnnotations, loadSavedCollections, normalizeCollectionName, sanitizeAnnotation,
  saveArticleAnnotations, saveSavedCollections,
} from './articleAnnotations.ts';

export const MAX_BACKUP_CHARS = 8 * 1024 * 1024;

export function exportBackupExtras() {
  const { lastSentDate: _lastSentDate, ...digest } = loadDigestSettings();
  return {
    dashboard: loadDashboardPrefs(),
    weatherPlace:loadWeatherPlace(),
    personalPalettes:loadPersonalPalettes(),
    feedView:loadFeedView(),
    gestures: loadGesturePreferences(),
    hiddenArticleKeys: loadHiddenArticleKeys(),
    amoled: loadAmoledEnabled(),
    feedDensity: loadFeedDensity(),
    performance: loadPerformancePrefs(),
    widget: readWidgetConfig('default'),
    mutedKeywords: loadMutedKeywords(),
    groupDuplicates: loadGroupDuplicates(),
    digest,
    readArticleKeys: loadReadArticleKeys(),
    collections: loadSavedCollections(),
    annotations: loadArticleAnnotations(),
  };
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}

function uniqueStrings(value: unknown[], limit: number, normalize: (value: string) => string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of value) {
    if (typeof raw !== 'string') continue;
    const clean = normalize(raw);
    const key = clean.toLocaleLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
    if (result.length >= limit) break;
  }
  return result;
}

// Unknown or missing fields from older backups never reset existing data.
export function restoreBackupExtras(value: unknown): boolean {
  const incoming = object(value);
  if (!incoming) return false;
  let changed = false;
  const paletteMerge=mergePersonalPalettes(incoming.personalPalettes);
  if(paletteMerge&&savePersonalPalettes(paletteMerge))changed=true;
  const feedView=object(incoming.feedView);
  if(feedView && ['all','rss','telegram','youtube'].includes(String(feedView.platform)) &&
      typeof feedView.category==='string' && typeof feedView.unreadOnly==='boolean' &&
      ['recent','source','unread'].includes(String(feedView.order))){
    saveFeedView(sanitizeFeedView(feedView));changed=true;
  }
  const dashboard = object(incoming.dashboard);
  if (dashboard && Array.isArray(dashboard.sectionOrder) && object(dashboard.visibleSections)) {
    saveDashboardPrefs(sanitizeDashboardPrefs(dashboard));
    changed = true;
  }
  if('weatherPlace' in incoming){
    const place=decodeWeatherPlace(incoming.weatherPlace);
    if(place!==undefined){try{saveWeatherPlace(place);changed=true;}catch{/* invalid/unavailable storage */}}
  }
  const gestures = object(incoming.gestures);
  if (gestures) {
    const next = loadGesturePreferences();
    let hasValidPreference = false;
    for (const key of ['enabled', 'inverted', 'haptic'] as const) {
      const value = gestures[key];
      if (typeof value !== 'boolean') continue;
      next[key] = value;
      hasValidPreference = true;
    }
    if (hasValidPreference) { saveGesturePreferences(next); changed = true; }
  }
  if (Array.isArray(incoming.hiddenArticleKeys)) {
    saveHiddenArticleKeys(sanitizeHiddenKeys([...sanitizeHiddenKeys(incoming.hiddenArticleKeys), ...loadHiddenArticleKeys()]));
    changed = true;
  }
  if (typeof incoming.amoled === 'boolean') { saveAmoledEnabled(incoming.amoled); changed = true; }
  if (incoming.feedDensity === 'compact' || incoming.feedDensity === 'standard' || incoming.feedDensity === 'large') {
    saveFeedDensity(incoming.feedDensity); changed = true;
  }
  const perf = object(incoming.performance);
  if (perf && (perf.profile === 'saver' || perf.profile === 'balanced' || perf.profile === 'reactive')
      && (perf.imageLoadingMode === 'always' || perf.imageLoadingMode === 'wifi-only' || perf.imageLoadingMode === 'on-demand')) {
    savePerformancePrefs({profile: perf.profile, imageLoadingMode: perf.imageLoadingMode});
    changed = true;
  }
  if (object(incoming.widget)) {
    writeWidgetConfig(sanitizeWidgetConfig({ ...readWidgetConfig(), ...(incoming.widget as object) }));
    changed = true;
  }
  if (Array.isArray(incoming.mutedKeywords)) {
    saveMutedKeywords(uniqueStrings(incoming.mutedKeywords, 60, normalizeFilterKeyword)); changed = true;
  }
  if (typeof incoming.groupDuplicates === 'boolean') {
    saveGroupDuplicates(incoming.groupDuplicates); changed = true;
  }
  const digest = object(incoming.digest);
  if (digest && typeof digest.enabled === 'boolean' &&
      typeof digest.hour === 'number' && Number.isInteger(digest.hour) && digest.hour >= 0 && digest.hour <= 23 &&
      typeof digest.minute === 'number' && Number.isInteger(digest.minute) && digest.minute >= 0 && digest.minute <= 59 &&
      (digest.maxItems === 3 || digest.maxItems === 5 || digest.maxItems === 8 || digest.maxItems === 10)) {
    // Delivery state belongs to this device; importing never consumes a daily slot.
    saveDigestSettings({ ...loadDigestSettings(), enabled: digest.enabled, hour: digest.hour, minute: digest.minute, maxItems: digest.maxItems });
    changed = true;
  }
  if (Array.isArray(incoming.readArticleKeys)) {
    const imported = incoming.readArticleKeys.filter((k): k is string => typeof k === 'string' && k.length <= 220 && !!k.trim()).slice(-2000);
    saveReadArticleKeys([...new Set([...imported, ...loadReadArticleKeys()])].slice(-2000)); changed = true;
  }
  if (Array.isArray(incoming.collections)) {
    saveSavedCollections(uniqueStrings([...loadSavedCollections(), ...incoming.collections], 24, normalizeCollectionName)); changed = true;
  }
  const annotations = object(incoming.annotations);
  if (annotations) {
    const merged = loadArticleAnnotations();
    for (const [key, val] of Object.entries(annotations).slice(0, 300)) {
      if (!key.trim() || key.length > 220 || ['__proto__', 'constructor', 'prototype'].includes(key)) continue;
      const clean = sanitizeAnnotation(val);
      if (!clean) continue;
      const existing = merged[key];
      const importedTime = Date.parse(clean.updatedAt);
      const localTime = existing ? Date.parse(existing.updatedAt) : NaN;
      if (!existing || (Number.isFinite(importedTime) && (!Number.isFinite(localTime) || importedTime > localTime))) {
        merged[key] = clean;
      }
    }
    saveArticleAnnotations(merged); changed = true;
  }
  return changed;
}
