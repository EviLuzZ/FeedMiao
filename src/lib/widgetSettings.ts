export type WidgetTextSize = 'sm' | 'md' | 'lg' | 'xl';

export type WidgetLayoutSize = '2x2' | '4x2' | '4x4';
export type WidgetLayoutMode = 'auto' | WidgetLayoutSize;
export type WidgetTheme = 'auto' | 'light' | 'dark' | 'amoled';
export type WidgetMaxArticles = 5 | 10 | 20 | 50;

export type WidgetQuickActionId =
  | 'refresh'
  | 'search'
  | 'saved'
  | 'notifications'
  | 'amazon'
  | 'sources'
  | 'tts'
  | 'open_app';

export interface WidgetTextSizeOption {
  id: WidgetTextSize;
  label: string;
  titleSp: number;
  metaSp: number;
  previewClass: string;
}

export interface WidgetQuickActionMeta {
  id: WidgetQuickActionId;
  label: string;
  shortLabel: string;
}

export interface WidgetConfig {
  layout: WidgetLayoutMode;
  theme: WidgetTheme;
  /** Surface opacity percentage from 40 (60% transparent) to 100 (opaque). */
  opacity: number;
  textSize: WidgetTextSize;
  maxArticles: WidgetMaxArticles;
  unreadOnly: boolean;
  /** Empty array means all enabled RSS sources. */
  selectedSources: string[];
  showThumbnails: boolean;
  showQuickActions: boolean;
  /** Ordered list of enabled quick actions. */
  quickActions: WidgetQuickActionId[];
}

export const WIDGET_TEXT_SIZE_OPTIONS: WidgetTextSizeOption[] = [
  { id: 'sm', label: 'Piccola', titleSp: 13, metaSp: 11, previewClass: 'text-[13px]' },
  { id: 'md', label: 'Media', titleSp: 14.5, metaSp: 11.5, previewClass: 'text-[14px]' },
  { id: 'lg', label: 'Grande', titleSp: 16, metaSp: 12.5, previewClass: 'text-[15.5px]' },
  { id: 'xl', label: 'Molto grande', titleSp: 18, metaSp: 13.5, previewClass: 'text-[17px]' },
];

export const WIDGET_LAYOUT_OPTIONS: Array<{ id: WidgetLayoutMode; label: string; hint: string }> = [
  { id: 'auto', label: 'Auto', hint: 'Adattivo' },
  { id: '2x2', label: '2×2', hint: 'Compatto' },
  { id: '4x2', label: '4×2', hint: 'Medio' },
  { id: '4x4', label: '4×4', hint: 'Esteso' },
];

export const WIDGET_THEME_OPTIONS: Array<{ id: WidgetTheme; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'light', label: 'Chiaro' },
  { id: 'dark', label: 'Scuro' },
  { id: 'amoled', label: 'AMOLED' },
];

export const WIDGET_MAX_ARTICLES_OPTIONS: Array<{ value: WidgetMaxArticles; label: string }> = [
  { value: 5, label: '5 articoli' },
  { value: 10, label: '10 articoli' },
  { value: 20, label: '20 articoli' },
  { value: 50, label: 'Tutti (max 50)' },
];

export const WIDGET_QUICK_ACTIONS: WidgetQuickActionMeta[] = [
  { id: 'refresh', label: 'Aggiornamento contenuti', shortLabel: 'Aggiorna' },
  { id: 'search', label: 'Ricerca universale', shortLabel: 'Cerca' },
  { id: 'saved', label: 'Articoli salvati', shortLabel: 'Salvati' },
  { id: 'notifications', label: 'Notifiche', shortLabel: 'Avvisi' },
  { id: 'amazon', label: 'Cali di prezzo Amazon', shortLabel: 'Amazon' },
  { id: 'sources', label: 'Filtri delle fonti', shortLabel: 'Fonti' },
  { id: 'tts', label: 'Lettura vocale', shortLabel: 'Ascolta' },
  { id: 'open_app', label: "Apertura dell'app", shortLabel: 'Apri app' },
];

export const ALL_WIDGET_QUICK_ACTION_IDS: WidgetQuickActionId[] = WIDGET_QUICK_ACTIONS.map(
  (item) => item.id
);

export const DEFAULT_WIDGET_QUICK_ACTIONS: WidgetQuickActionId[] = [
  'refresh',
  'search',
  'saved',
  'notifications',
  'amazon',
  'sources',
  'tts',
  'open_app',
];

export const WIDGET_CONFIG_CHANGED_EVENT = 'feedmiao-widget-config-changed';

const STORAGE_KEY = 'sfoglia_widget_text_size_v1';
const CONFIG_STORAGE_PREFIX = 'feedmiao_widget_config_v2_';

export const DEFAULT_WIDGET_CONFIG: WidgetConfig = {
  layout: 'auto',
  theme: 'auto',
  opacity: 100,
  textSize: 'md',
  maxArticles: 10,
  unreadOnly: false,
  selectedSources: [],
  showThumbnails: true,
  showQuickActions: true,
  quickActions: [...DEFAULT_WIDGET_QUICK_ACTIONS],
};

function isWidgetTextSize(value: unknown): value is WidgetTextSize {
  return value === 'sm' || value === 'md' || value === 'lg' || value === 'xl';
}

function isWidgetLayoutMode(value: unknown): value is WidgetLayoutMode {
  return value === 'auto' || value === '2x2' || value === '4x2' || value === '4x4';
}

function isWidgetTheme(value: unknown): value is WidgetTheme {
  return value === 'auto' || value === 'light' || value === 'dark' || value === 'amoled';
}

function isWidgetMaxArticles(value: unknown): value is WidgetMaxArticles {
  return value === 5 || value === 10 || value === 20 || value === 50;
}

function isWidgetQuickActionId(value: unknown): value is WidgetQuickActionId {
  return (
    typeof value === 'string' &&
    (ALL_WIDGET_QUICK_ACTION_IDS as readonly string[]).includes(value)
  );
}

export function clampWidgetOpacity(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) return 100;
  return Math.min(100, Math.max(40, Math.round(numeric / 5) * 5));
}

export function sanitizeWidgetConfig(
  raw: unknown,
  fallbackTextSize: WidgetTextSize = 'md'
): WidgetConfig {
  const base: WidgetConfig = {
    ...DEFAULT_WIDGET_CONFIG,
    textSize: fallbackTextSize,
    quickActions: [...DEFAULT_WIDGET_QUICK_ACTIONS],
    selectedSources: [],
  };
  if (!raw || typeof raw !== 'object') {
    return base;
  }
  const obj = raw as Record<string, unknown>;
  const rawSources = Array.isArray(obj.selectedSources)
    ? Array.from(
        new Set(
          obj.selectedSources
            .filter((s): s is string => typeof s === 'string')
            .map((s) => s.trim())
            .filter(Boolean)
        )
      )
    : base.selectedSources;

  let quickActions = base.quickActions;
  if (Array.isArray(obj.quickActions)) {
    const valid = Array.from(new Set(obj.quickActions.filter(isWidgetQuickActionId)));
    quickActions = valid;
  }

  return {
    layout: isWidgetLayoutMode(obj.layout) ? obj.layout : base.layout,
    theme: isWidgetTheme(obj.theme) ? obj.theme : base.theme,
    opacity: clampWidgetOpacity(obj.opacity ?? base.opacity),
    textSize: isWidgetTextSize(obj.textSize) ? obj.textSize : base.textSize,
    maxArticles: isWidgetMaxArticles(obj.maxArticles) ? obj.maxArticles : base.maxArticles,
    unreadOnly: typeof obj.unreadOnly === 'boolean' ? obj.unreadOnly : base.unreadOnly,
    selectedSources: rawSources,
    showThumbnails:
      typeof obj.showThumbnails === 'boolean' ? obj.showThumbnails : base.showThumbnails,
    showQuickActions:
      typeof obj.showQuickActions === 'boolean' ? obj.showQuickActions : base.showQuickActions,
    quickActions,
  };
}

export function readWidgetTextSize(): WidgetTextSize {
  if (typeof window === 'undefined') return 'md';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (isWidgetTextSize(raw)) {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'md';
}

export function writeWidgetTextSize(size: WidgetTextSize): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, size);
    const existingRaw = window.localStorage.getItem(`${CONFIG_STORAGE_PREFIX}default`);
    if (existingRaw) {
      const parsed = sanitizeWidgetConfig(JSON.parse(existingRaw), size);
      if (parsed.textSize !== size) {
        parsed.textSize = size;
        window.localStorage.setItem(`${CONFIG_STORAGE_PREFIX}default`, JSON.stringify(parsed));
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export function readWidgetConfig(widgetId = 'default'): WidgetConfig {
  const legacySize = readWidgetTextSize();
  if (typeof window === 'undefined') {
    return sanitizeWidgetConfig(null, legacySize);
  }
  try {
    const raw = window.localStorage.getItem(`${CONFIG_STORAGE_PREFIX}${widgetId}`);
    if (raw) {
      return sanitizeWidgetConfig(JSON.parse(raw), legacySize);
    }
    if (widgetId !== 'default') {
      const fallbackRaw = window.localStorage.getItem(`${CONFIG_STORAGE_PREFIX}default`);
      if (fallbackRaw) {
        return sanitizeWidgetConfig(JSON.parse(fallbackRaw), legacySize);
      }
    }
  } catch {
    // Ignore storage errors
  }
  return sanitizeWidgetConfig(null, legacySize);
}

export function writeWidgetConfig(
  config: Partial<WidgetConfig>,
  widgetId = 'default'
): WidgetConfig {
  const current = readWidgetConfig(widgetId);
  const next = sanitizeWidgetConfig({ ...current, ...config }, current.textSize);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${CONFIG_STORAGE_PREFIX}${widgetId}`, JSON.stringify(next));
      if (widgetId === 'default') {
        window.localStorage.setItem(STORAGE_KEY, next.textSize);
      }
      window.dispatchEvent(
        new CustomEvent(WIDGET_CONFIG_CHANGED_EVENT, {
          detail: { widgetId, config: next },
        })
      );
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}

export function getWidgetTextSizeOption(size: WidgetTextSize): WidgetTextSizeOption {
  return WIDGET_TEXT_SIZE_OPTIONS.find((opt) => opt.id === size) ?? WIDGET_TEXT_SIZE_OPTIONS[1];
}

export function getMaxQuickActionsForLayout(
  layoutSize: WidgetLayoutSize,
  wide = false
): number {
  if (layoutSize === '2x2') return 3;
  if (layoutSize === '4x2') return wide ? 6 : 5;
  return wide ? 8 : 6;
}

export function getVisibleQuickActions(
  quickActions: readonly WidgetQuickActionId[],
  layoutSize: WidgetLayoutSize,
  wide = false
): WidgetQuickActionId[] {
  const max = getMaxQuickActionsForLayout(layoutSize, wide);
  return quickActions.slice(0, max);
}

export function moveWidgetQuickAction(
  actions: readonly WidgetQuickActionId[],
  id: WidgetQuickActionId,
  delta: -1 | 1
): WidgetQuickActionId[] {
  const idx = actions.indexOf(id);
  if (idx < 0) return [...actions];
  const target = idx + delta;
  if (target < 0 || target >= actions.length) return [...actions];
  const next = [...actions];
  const [moved] = next.splice(idx, 1);
  next.splice(target, 0, moved);
  return next;
}

export function toggleWidgetQuickAction(
  actions: readonly WidgetQuickActionId[],
  id: WidgetQuickActionId
): WidgetQuickActionId[] {
  if (actions.includes(id)) {
    return actions.filter((item) => item !== id);
  }
  return [...actions, id];
}

export function filterArticlesForWidget<
  T extends { sourceName: string; articleKey?: string; link?: string }
>(
  articles: readonly T[],
  config: Pick<WidgetConfig, 'selectedSources' | 'unreadOnly' | 'maxArticles'>,
  readKeySet?: ReadonlySet<string>
): T[] {
  const sourceFilter =
    config.selectedSources.length > 0
      ? new Set(config.selectedSources.map((s) => s.trim().toLowerCase()))
      : null;

  const filtered: T[] = [];
  for (const article of articles) {
    if (sourceFilter && !sourceFilter.has(article.sourceName.trim().toLowerCase())) {
      continue;
    }
    if (config.unreadOnly && readKeySet) {
      const key = article.articleKey || article.link || '';
      if (key && readKeySet.has(key)) {
        continue;
      }
    }
    filtered.push(article);
    if (filtered.length >= config.maxArticles) {
      break;
    }
  }
  return filtered;
}
