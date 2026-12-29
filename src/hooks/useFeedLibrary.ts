import {feedEndpointKey,canonicalFeedEndpoint} from '../lib/feedUrl';
import { usePersonalPalettes,activePersonalPalette,applyPersonalPalette,savePersonalPalettes,loadPersonalPalettes } from '../lib/customPalettes';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { commitStateUpdate } from '../lib/committedState';
import { applyFeedEdit, type FeedEdit, type FeedEditResult } from '../lib/feedEdit';
import { APP_NAME, APP_VERSION } from '../lib/appInfo';
import { getSavedGitHubRepo, normalizeGitHubRepo, saveGitHubRepo } from '../lib/appUpdater';
import { shareNativeBackupFile, syncNativeWidgetPalette } from '../lib/clientRss';
import {
  readNotificationSettings,
  sanitizeNotificationSettingsInput,
  writeNotificationSettings,
  type NotificationSettings,
} from '../lib/notifications';
import {
  loadSavedArticles,
  mergeImportedSavedArticles,
} from '../lib/savedArticles';
import {
  loadAmazonProducts,
  mergeImportedAmazonProducts,
} from '../lib/amazon';
import {
  loadTelegramChannels,
  mergeImportedTelegramChannels,
} from '../lib/telegram';
import {
  DEFAULT_TTS_RATE,
  DEFAULT_TTS_VOICE,
  TTS_RATE_OPTIONS,
  VALID_TTS_VOICES,
  type TtsRate,
  type TtsVoiceId,
} from '../lib/tts';
import type { ReadingSession } from './useReadingStats';
import {
  CATEGORIES,
  isSafeHttpUrl,
  makeSafeFeedId,
  type ColorPalette,
  type DesignStyle,
  type FeedSource,
  type FontPreset,
  type TextSize,
  type ThemeMode,
} from '../types/feed';
import { useAmoledEnabled } from '../lib/settingsPrefs';
import { exportBackupExtras, restoreBackupExtras, MAX_BACKUP_CHARS } from '../lib/backupExtras';

const LS_THEME_KEY = 'sfoglia_theme_v2';
const LS_DESIGN_STYLE_KEY = 'sfoglia_design_style_v1';
const LS_PALETTE_KEY = 'sfoglia_palette_v1';
const LS_TEXT_SIZE_KEY = 'sfoglia_text_size_v1';
const LS_FONT_PRESET_KEY = 'sfoglia_font_preset_v1';
const LS_TTS_VOICE_KEY = 'sfoglia_tts_voice_v1';
const LS_TTS_DEVICE_VOICE_KEY = 'sfoglia_tts_device_voice_v1';
const LS_TTS_RATE_KEY = 'sfoglia_tts_rate_v1';
const LS_FEEDS_KEY = 'sfoglia_local_feeds_v1';
const LS_CUSTOM_CATEGORIES_KEY = 'sfoglia_custom_categories_v1';
const LS_DISMISSED_SITES_KEY = 'sfoglia_dismissed_sites_v1';

const VALID_THEMES: readonly ThemeMode[] = ['light', 'dark', 'auto'];
const VALID_DESIGN_STYLES: readonly DesignStyle[] = ['minimal', 'drawer'];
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

const MINIMAL_BAR_COLORS: Record<ColorPalette, { light: string; dark: string }> = {
  violet: { light: '#F9F8FC', dark: '#0E0A18' },
  sage: { light: '#F7F9F8', dark: '#101211' },
  ocean: { light: '#F7F9FC', dark: '#0F1218' },
  terracotta: { light: '#FAF9F8', dark: '#12100F' },
  graphite: { light: '#F8F8F9', dark: '#101013' },
  magenta: { light: '#FDF7FA', dark: '#150E13' },
  coral: { light: '#FFF9F7', dark: '#160F0D' },
  crimson: { light: '#FEF8F8', dark: '#160E0E' },
  amber: { light: '#FFFDF4', dark: '#15120A' },
  lime: { light: '#F8FCF2', dark: '#10140B' },
  cyan: { light: '#F4FCFD', dark: '#0B1316' },
  cobalt: { light: '#F5F8FF', dark: '#0C101A' },
};

function getSystemDarkPreference(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function readCustomCategories(): string[] {
  try {
    const raw = localStorage.getItem(LS_CUSTOM_CATEGORIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string')
      .map((s) => s.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 30);
  } catch {
    return [];
  }
}

function writeCustomCategories(categories: string[]) {
  try {
    localStorage.setItem(LS_CUSTOM_CATEGORIES_KEY, JSON.stringify(categories));
  } catch {
    // Ignore storage error
  }
}

function readDismissedSiteIds(): string[] {
  try {
    const raw = localStorage.getItem(LS_DISMISSED_SITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string')
      .map((s) => s.trim().slice(0, 64))
      .filter(Boolean)
      .slice(0, 120);
  } catch {
    return [];
  }
}

function writeDismissedSiteIds(ids: string[]) {
  try {
    localStorage.setItem(LS_DISMISSED_SITES_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage error
  }
}

function normalizeFeed(
  input: Omit<FeedSource, 'id' | 'enabled'> & { id?: string; enabled?: boolean }
): FeedSource {
  const endpoint = canonicalFeedEndpoint(input.url);
  const safeUrl = isSafeHttpUrl(endpoint)
    ? endpoint.slice(0, 1000)
    : 'https://example.com/feed';
  const safeSiteUrl = isSafeHttpUrl(input.siteUrl)
    ? input.siteUrl.trim().slice(0, 1000)
    : safeUrl;
  const safeFavicon = isSafeHttpUrl(input.faviconUrl)
    ? input.faviconUrl.trim().slice(0, 1000)
    : '';
  const safeAddedAt =
    typeof input.addedAt === 'string' && input.addedAt.trim()
      ? input.addedAt.trim().slice(0, 64)
      : undefined;
  return {
    id: input.id && input.id.trim() ? input.id.trim() : makeSafeFeedId(safeUrl),
    name: (input.name || 'Sito RSS').trim().slice(0, 120) || 'Sito RSS',
    url: safeUrl,
    siteUrl: safeSiteUrl,
    category: (input.category || 'Notizie').trim().slice(0, 40) || 'Notizie',
    faviconUrl: safeFavicon,
    enabled: input.enabled !== false,
    ...(safeAddedAt ? { addedAt: safeAddedAt } : {}),
  };
}

function readLocalFeeds(): FeedSource[] {
  try {
    const raw = localStorage.getItem(LS_FEEDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean: FeedSource[] = [];
    for (const item of parsed.slice(0, 100)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Partial<FeedSource>;
      if (typeof rec.url !== 'string' || !isSafeHttpUrl(rec.url)) continue;
      clean.push(
        normalizeFeed({
          id: typeof rec.id === 'string' ? rec.id : undefined,
          name: typeof rec.name === 'string' ? rec.name : 'Sito RSS',
          url: rec.url,
          siteUrl: typeof rec.siteUrl === 'string' ? rec.siteUrl : rec.url,
          category: typeof rec.category === 'string' ? rec.category : 'Notizie',
          faviconUrl: typeof rec.faviconUrl === 'string' ? rec.faviconUrl : '',
          enabled: rec.enabled !== false,
          addedAt: typeof rec.addedAt === 'string' ? rec.addedAt : undefined,
        })
      );
    }
    return clean;
  } catch {
    return [];
  }
}

function writeLocalFeeds(feeds: FeedSource[]) {
  try {
    localStorage.setItem(LS_FEEDS_KEY, JSON.stringify(feeds));
  } catch {
    // Ignore storage quota or private mode error
  }
}

export function useFeedLibrary() {
  const [feeds, setFeedsState] = useState<FeedSource[]>(() => readLocalFeeds());
  const feedsRef = useRef(feeds);
  const setFeeds = useCallback((update: FeedSource[] | ((previous: FeedSource[]) => FeedSource[])) => {
    commitStateUpdate(feedsRef, update, setFeedsState);
  }, []);
  const [customCategories, setCustomCategories] = useState<string[]>(() =>
    readCustomCategories()
  );
  const [dismissedSiteIds, setDismissedSiteIds] = useState<string[]>(() =>
    readDismissedSiteIds()
  );

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(LS_THEME_KEY) as ThemeMode | null;
      return saved && VALID_THEMES.includes(saved) ? saved : 'light';
    } catch {
      return 'light';
    }
  });

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    getSystemDarkPreference()
  );

  // Legacy hamburger drawer layout has been retired: always use the new interface
  const designStyle = 'minimal' as DesignStyle;
  const setDesignStyleState = useCallback((_next: DesignStyle) => {
    // Kept as a no-op for backwards-compatible cloud/backup callers
  }, []);

  const [colorPalette, setColorPaletteState] = useState<ColorPalette>(() => {
    try {
      const saved = localStorage.getItem(LS_PALETTE_KEY) as ColorPalette | null;
      return saved && VALID_PALETTES.includes(saved) ? saved : 'violet';
    } catch {
      return 'violet';
    }
  });

  const [textSize, setTextSizeState] = useState<TextSize>(() => {
    try {
      const saved = localStorage.getItem(LS_TEXT_SIZE_KEY) as TextSize | null;
      return saved && VALID_TEXT_SIZES.includes(saved) ? saved : 'md';
    } catch {
      return 'md';
    }
  });

  const [fontPreset, setFontPresetState] = useState<FontPreset>(() => {
    try {
      const saved = localStorage.getItem(LS_FONT_PRESET_KEY) as FontPreset | null;
      return saved && VALID_FONT_PRESETS.includes(saved) ? saved : 'outfit';
    } catch {
      return 'outfit';
    }
  });

  const [ttsVoice, setTtsVoiceState] = useState<TtsVoiceId>(() => {
    try {
      const saved = localStorage.getItem(LS_TTS_VOICE_KEY) as TtsVoiceId | null;
      return saved && VALID_TTS_VOICES.includes(saved) ? saved : DEFAULT_TTS_VOICE;
    } catch {
      return DEFAULT_TTS_VOICE;
    }
  });

  const [ttsDeviceVoiceUri, setTtsDeviceVoiceUriState] = useState<string>(() => {
    try {
      return (localStorage.getItem(LS_TTS_DEVICE_VOICE_KEY) || '').slice(0, 240);
    } catch {
      return '';
    }
  });

  const [ttsRate, setTtsRateState] = useState<TtsRate>(() => {
    try {
      const raw = localStorage.getItem(LS_TTS_RATE_KEY);
      const num = raw ? Number(raw) : NaN;
      return TTS_RATE_OPTIONS.includes(num as TtsRate)
        ? (num as TtsRate)
        : DEFAULT_TTS_RATE;
    } catch {
      return DEFAULT_TTS_RATE;
    }
  });

  // Track device/OS dark mode changes in real time
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches);
    };
    setSystemPrefersDark(mql.matches);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handleChange);
      return () => mql.removeEventListener('change', handleChange);
    }
    mql.addListener(handleChange);
    return () => mql.removeListener(handleChange);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    theme === 'auto' ? (systemPrefersDark ? 'dark' : 'light') : theme;

  // Apply Tailwind v4 .dark class based on explicit or automatic system theme
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    try {
      localStorage.setItem(LS_THEME_KEY, theme);
    } catch {
      // Ignore storage error
    }
  }, [theme, resolvedTheme]);

  // Apply design style (minimal vs drawer) via root data attribute
  useEffect(() => {
    document.documentElement.dataset.design = designStyle;
    try {
      localStorage.setItem(LS_DESIGN_STYLE_KEY, designStyle);
    } catch {
      // Ignore storage error
    }
  }, [designStyle]);

  // Apply global color palette via root data attribute
  useEffect(() => {
    document.documentElement.dataset.palette = colorPalette;
    try {
      localStorage.setItem(LS_PALETTE_KEY, colorPalette);
    } catch {
      // Ignore storage error
    }
  }, [colorPalette]);

  const personalPalettes = usePersonalPalettes();
  const personalPalette = activePersonalPalette(personalPalettes);
  useEffect(()=>{
    applyPersonalPalette(document.documentElement,personalPalette,resolvedTheme);
    return ()=>applyPersonalPalette(document.documentElement,undefined,resolvedTheme);
  },[personalPalette,resolvedTheme]);
  useEffect(()=>{
    syncNativeWidgetPalette(personalPalette?{light:personalPalette.light,dark:personalPalette.dark,ribbon:personalPalette.ribbon}:{});
  },[personalPalette]);
  const chooseBuiltInPalette=useCallback((palette:ColorPalette)=>{
    const current=loadPersonalPalettes();
    if(current.activeId&&!savePersonalPalettes({...current,activeId:null}))return;
    setColorPaletteState(palette);
  },[]);
  const amoledEnabled = useAmoledEnabled();

  // Sync browser theme-color and Android native system bar colors/icons
  useEffect(() => {
    const isDark = resolvedTheme === 'dark';
    const colors =
      MINIMAL_BAR_COLORS[colorPalette] || MINIMAL_BAR_COLORS.violet;
    const barHex = isDark ? (amoledEnabled ? '#000000' : personalPalette?.dark.background ?? colors.dark) : personalPalette?.light.background ?? colors.light;

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', barHex);
    }

    try {
      const nativeBridge = (
        window as unknown as {
          SfogliaNative?: { syncSystemBars?: (hex: string, dark: boolean) => void };
        }
      ).SfogliaNative;
      nativeBridge?.syncSystemBars?.(barHex, isDark);
    } catch {
      // Ignore when not running inside the Android wrapper
    }
  }, [colorPalette, designStyle, resolvedTheme, amoledEnabled, personalPalette]);

  // Apply global text scale via root data attribute
  useEffect(() => {
    document.documentElement.dataset.textSize = textSize;
    try {
      localStorage.setItem(LS_TEXT_SIZE_KEY, textSize);
    } catch {
      // Ignore storage error
    }
  }, [textSize]);

  // Apply global font preset via root data attribute
  useEffect(() => {
    document.documentElement.dataset.font = fontPreset;
    try {
      localStorage.setItem(LS_FONT_PRESET_KEY, fontPreset);
    } catch {
      // Ignore storage error
    }
  }, [fontPreset]);

  // Persist AI voice reading preferences
  useEffect(() => {
    try {
      localStorage.setItem(LS_TTS_VOICE_KEY, ttsVoice);
    } catch {
      // Ignore storage error
    }
  }, [ttsVoice]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_TTS_DEVICE_VOICE_KEY, ttsDeviceVoiceUri);
    } catch {
      // Ignore storage error
    }
  }, [ttsDeviceVoiceUri]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_TTS_RATE_KEY, String(ttsRate));
    } catch {
      // Ignore storage error
    }
  }, [ttsRate]);

  // Persist local copy on device so the user's sites stay available even offline
  useEffect(() => {
    writeLocalFeeds(feeds);
  }, [feeds]);

  useEffect(() => {
    writeCustomCategories(customCategories);
  }, [customCategories]);

  useEffect(() => {
    writeDismissedSiteIds(dismissedSiteIds);
  }, [dismissedSiteIds]);

  const allCategories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const addUnique = (cat: string) => {
      const clean = cat.trim().slice(0, 40);
      if (!clean) return;
      const lower = clean.toLowerCase();
      if (seen.has(lower)) return;
      seen.add(lower);
      list.push(clean);
    };
    for (const c of CATEGORIES) addUnique(c);
    for (const c of customCategories) addUnique(c);
    for (const f of feeds) {
      if (f.category) addUnique(f.category);
    }
    return list;
  }, [customCategories, feeds]);

  const addCustomCategory = useCallback(
    (name: string): string | null => {
      const clean = name.trim().replace(/\s+/g, ' ').slice(0, 40);
      if (!clean) return null;
      const existing = allCategories.find(
        (c) => c.toLowerCase() === clean.toLowerCase()
      );
      if (existing) return existing;
      setCustomCategories((prev) => [...prev, clean].slice(0, 30));
      return clean;
    },
    [allCategories]
  );

  const removeCustomCategory = useCallback((name: string) => {
    const lower = name.toLowerCase();
    setCustomCategories((prev) => prev.filter((c) => c.toLowerCase() !== lower));
  }, []);

  const dismissSuggestedSite = useCallback((siteId: string) => {
    const clean = siteId.trim().slice(0, 64);
    if (!clean) return;
    setDismissedSiteIds((prev) =>
      prev.includes(clean) ? prev : [...prev, clean].slice(-120)
    );
  }, []);

  const undismissSuggestedSite = useCallback((siteId: string) => {
    setDismissedSiteIds((prev) => prev.filter((id) => id !== siteId));
  }, []);

  const resetDismissedSites = useCallback(() => {
    setDismissedSiteIds([]);
  }, []);

  const requestAddFeed = useCallback(
    (
      input: Omit<FeedSource, 'id' | 'enabled'> & { id?: string },
      onSuccess?: () => void
    ) => {
      const nextItem = normalizeFeed({
        ...input,
        addedAt: input.addedAt || new Date().toISOString(),
      });
      setFeeds((prev) => {
        if (prev.some((f) => feedEndpointKey(f.url) === feedEndpointKey(nextItem.url))) {
          return prev;
        }
        return [nextItem, ...prev].slice(0, 100);
      });
      onSuccess?.();
    },
    []
  );

  const requestEditFeed = useCallback((original: FeedSource, edit: FeedEdit): FeedEditResult => {
    const result=applyFeedEdit(feedsRef.current,original,edit);
    if(!result.ok)return {ok:false,error:result.error};
    if(result.changed)setFeeds(result.feeds);
    return {ok:true,changed:result.changed,urlChanged:result.urlChanged};
  }, [setFeeds]);

  const requestRemoveFeed = useCallback((feed: FeedSource) => {
    setFeeds((prev) => prev.filter((f) => f.id !== feed.id));
  }, []);

  const requestToggleFeed = useCallback((feed: FeedSource) => {
    setFeeds((prev) =>
      prev.map((f) => (f.id === feed.id ? { ...f, enabled: !f.enabled } : f))
    );
  }, []);

  const requestUpdateCategory = useCallback(
    (feed: FeedSource, nextCategory: string) => {
      if (feed.category === nextCategory) return;
      setFeeds((prev) =>
        prev.map((f) =>
          f.id === feed.id ? { ...f, category: nextCategory } : f
        )
      );
    },
    []
  );

  const exportBackup = useCallback(
    (extra?: {
      readingSessions?: ReadingSession[];
      trackingEnabled?: boolean;
    }): {
      ok: boolean;
      method: 'native' | 'download';
      message: string;
    } => {
      const now = new Date();
      const dateStamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const savedGitHubRepo = getSavedGitHubRepo();
      const notificationSettings = readNotificationSettings();
      const payload = {
        version: 3,
        extras: exportBackupExtras(),
        app: APP_NAME,
        appVersion: APP_VERSION,
        exportedAt: now.toISOString(),
        feeds,
        customCategories,
        dismissedSiteIds,
        theme,
        designStyle,
        colorPalette,
        textSize,
        fontPreset,
        ttsVoice,
        ttsDeviceVoiceUri: ttsDeviceVoiceUri || undefined,
        ttsRate,
        githubRepo: savedGitHubRepo || undefined,
        notificationSettings,
        savedArticles: loadSavedArticles(),
        telegramChannels: loadTelegramChannels(),
        amazonProducts: loadAmazonProducts(),
        readingSessions: extra?.readingSessions ?? [],
        trackingEnabled:
          typeof extra?.trackingEnabled === 'boolean'
            ? extra.trackingEnabled
            : true,
      };
      const json = JSON.stringify(payload);
      if (json.length > MAX_BACKUP_CHARS) return { ok: false, method: 'download', message: 'Backup troppo grande: esporta OPML per conservare almeno le fonti.' };
      const filename = `feedmiao-backup-${dateStamp}.json`;

      if (shareNativeBackupFile(filename, json)) {
        return {
          ok: true,
          method: 'native',
          message: `Backup pronto (${filename}): scegli dove salvarlo dal menu del dispositivo.`,
        };
      }

      try {
        const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return {
          ok: true,
          method: 'download',
          message: `Salvataggi esportati in ${filename}.`,
        };
      } catch {
        return {
          ok: false,
          method: 'download',
          message: 'Impossibile creare il file di backup su questo dispositivo.',
        };
      }
    },
    [feeds, customCategories, dismissedSiteIds, theme, designStyle, colorPalette, textSize, fontPreset, ttsVoice, ttsDeviceVoiceUri, ttsRate]
  );

  const importBackupFromText = useCallback(
    (
      rawText: string,
      onRestoreStats?: (sessions: unknown, trackingEnabled?: boolean) => number
    ): { ok: boolean; addedCount: number; message: string } => {
      if (rawText.length > MAX_BACKUP_CHARS) {
        return {
          ok: false,
          addedCount: 0,
          message: 'Il file selezionato supera la dimensione massima consentita (8 MB).',
        };
      }

      const trimmed = rawText.trim();
      if (!trimmed) {
        return {
          ok: false,
          addedCount: 0,
          message: 'Il file selezionato è vuoto.',
        };
      }

      const parsedFeeds: FeedSource[] = [];
      const importedCategories: string[] = [];
      const importedDismissedIds: string[] = [];
      let importedTheme: ThemeMode | null = null;
      let importedDesignStyle: DesignStyle | null = null;
      let importedPalette: ColorPalette | null = null;
      let importedTextSize: TextSize | null = null;
      let importedFont: FontPreset | null = null;
      let importedTtsVoice: TtsVoiceId | null = null;
      let importedTtsDeviceVoiceUri: string | null = null;
      let importedTtsRate: TtsRate | null = null;
      let importedGitHubRepo: string | null = null;
      let importedNotificationSettings: NotificationSettings | null = null;
      let importedSavedArticlesRaw: unknown = undefined;
      let importedTelegramChannelsRaw: unknown = undefined;
      let importedAmazonProductsRaw: unknown = undefined;
      let importedRawSessions: unknown = undefined;
      let importedTrackingEnabled: boolean | undefined = undefined;
      let importedExtras: unknown;

      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed) as unknown;
          let rawList: unknown[] | null = null;

          if (Array.isArray(parsed)) {
            rawList = parsed;
          } else if (parsed && typeof parsed === 'object') {
            const obj = parsed as Record<string, unknown>;
            importedExtras = obj.extras;
            if (Array.isArray(obj.feeds)) {
              rawList = obj.feeds;
            }
            if (Array.isArray(obj.customCategories)) {
              for (const c of obj.customCategories.slice(0, 30)) {
                if (typeof c === 'string') {
                  const clean = c.trim().slice(0, 40);
                  if (clean) importedCategories.push(clean);
                }
              }
            }
            if (Array.isArray(obj.dismissedSiteIds)) {
              for (const id of obj.dismissedSiteIds.slice(0, 120)) {
                if (typeof id === 'string') {
                  const clean = id.trim().slice(0, 64);
                  if (clean) importedDismissedIds.push(clean);
                }
              }
            }
            if (
              typeof obj.theme === 'string' &&
              VALID_THEMES.includes(obj.theme as ThemeMode)
            ) {
              importedTheme = obj.theme as ThemeMode;
            }
            if (
              typeof obj.designStyle === 'string' &&
              VALID_DESIGN_STYLES.includes(obj.designStyle as DesignStyle)
            ) {
              // Legacy drawer style is automatically migrated to the current interface
              importedDesignStyle = 'minimal';
            }
            if (
              typeof obj.colorPalette === 'string' &&
              VALID_PALETTES.includes(obj.colorPalette as ColorPalette)
            ) {
              importedPalette = obj.colorPalette as ColorPalette;
            }
            if (
              typeof obj.textSize === 'string' &&
              VALID_TEXT_SIZES.includes(obj.textSize as TextSize)
            ) {
              importedTextSize = obj.textSize as TextSize;
            }
            if (
              typeof obj.fontPreset === 'string' &&
              VALID_FONT_PRESETS.includes(obj.fontPreset as FontPreset)
            ) {
              importedFont = obj.fontPreset as FontPreset;
            }
            if (
              typeof obj.ttsVoice === 'string' &&
              VALID_TTS_VOICES.includes(obj.ttsVoice as TtsVoiceId)
            ) {
              importedTtsVoice = obj.ttsVoice as TtsVoiceId;
            }
            if (typeof obj.ttsDeviceVoiceUri === 'string') {
              importedTtsDeviceVoiceUri = obj.ttsDeviceVoiceUri.slice(0, 240);
            }
            if (
              typeof obj.ttsRate === 'number' &&
              TTS_RATE_OPTIONS.includes(obj.ttsRate as TtsRate)
            ) {
              importedTtsRate = obj.ttsRate as TtsRate;
            }
            if (typeof obj.githubRepo === 'string') {
              const normalizedRepo = normalizeGitHubRepo(obj.githubRepo);
              if (normalizedRepo) {
                importedGitHubRepo = normalizedRepo;
              }
            }
            if (obj.notificationSettings) {
              const cleanNotif = sanitizeNotificationSettingsInput(obj.notificationSettings);
              if (cleanNotif) {
                importedNotificationSettings = cleanNotif;
              }
            }
            if (Array.isArray(obj.savedArticles)) {
              importedSavedArticlesRaw = obj.savedArticles;
            }
            if (Array.isArray(obj.telegramChannels)) {
              importedTelegramChannelsRaw = obj.telegramChannels;
            }
            if (Array.isArray(obj.amazonProducts)) {
              importedAmazonProductsRaw = obj.amazonProducts;
            }
            if (Array.isArray(obj.readingSessions)) {
              importedRawSessions = obj.readingSessions;
            }
            if (typeof obj.trackingEnabled === 'boolean') {
              importedTrackingEnabled = obj.trackingEnabled;
            }
          }

          if (rawList) {
            for (const item of rawList.slice(0, 100)) {
              if (!item || typeof item !== 'object') continue;
              const rec = item as Partial<FeedSource>;
              if (typeof rec.url !== 'string' || !isSafeHttpUrl(rec.url)) continue;
              parsedFeeds.push(
                normalizeFeed({
                  id: typeof rec.id === 'string' ? rec.id : undefined,
                  name: typeof rec.name === 'string' ? rec.name : 'Sito RSS',
                  url: rec.url,
                  siteUrl:
                    typeof rec.siteUrl === 'string' && isSafeHttpUrl(rec.siteUrl)
                      ? rec.siteUrl
                      : rec.url,
                  category:
                    typeof rec.category === 'string' ? rec.category : 'Notizie',
                  faviconUrl:
                    typeof rec.faviconUrl === 'string' &&
                    isSafeHttpUrl(rec.faviconUrl)
                      ? rec.faviconUrl
                      : '',
                  enabled: rec.enabled !== false,
                  addedAt: typeof rec.addedAt === 'string' ? rec.addedAt : undefined,
                })
              );
            }
          }
        } catch {
          return {
            ok: false,
            addedCount: 0,
            message: 'Il file JSON non è valido o è danneggiato.',
          };
        }
      } else if (/<opml\b/i.test(trimmed) || /<outline\b/i.test(trimmed)) {
        try {
          const doc = new DOMParser().parseFromString(trimmed, 'text/xml');
          if (doc.querySelector('parsererror')) {
            return {
              ok: false,
              addedCount: 0,
              message: 'Il file OPML/XML non è valido.',
            };
          }
          const outlines = Array.from(doc.getElementsByTagName('outline'));
          for (const el of outlines) {
            if (parsedFeeds.length >= 100) break;
            const xmlUrl = (
              el.getAttribute('xmlUrl') ||
              el.getAttribute('xmlurl') ||
              ''
            ).trim();
            if (!xmlUrl || !isSafeHttpUrl(xmlUrl)) continue;

            const htmlUrlRaw = (
              el.getAttribute('htmlUrl') ||
              el.getAttribute('htmlurl') ||
              ''
            ).trim();
            const siteUrl = isSafeHttpUrl(htmlUrlRaw) ? htmlUrlRaw : xmlUrl;

            let fallbackName = 'Sito RSS';
            try {
              fallbackName = new URL(siteUrl).hostname.replace(/^www\./, '');
            } catch {
              // Keep default
            }
            const name =
              (
                el.getAttribute('title') ||
                el.getAttribute('text') ||
                fallbackName
              ).trim() || fallbackName;

            let category = 'Notizie';
            const parent = el.parentElement;
            if (
              parent &&
              parent.tagName.toLowerCase() === 'outline' &&
              !parent.getAttribute('xmlUrl') &&
              !parent.getAttribute('xmlurl')
            ) {
              const parentLabel = (
                parent.getAttribute('title') ||
                parent.getAttribute('text') ||
                ''
              ).trim();
              if (parentLabel) category = parentLabel;
            }

            parsedFeeds.push(
              normalizeFeed({
                name,
                url: xmlUrl,
                siteUrl,
                category,
                faviconUrl: '',
                enabled: true,
              })
            );
          }
        } catch {
          return {
            ok: false,
            addedCount: 0,
            message: 'Impossibile leggere il file OPML selezionato.',
          };
        }
      } else {
        return {
          ok: false,
          addedCount: 0,
          message:
            'Formato non riconosciuto. Seleziona un backup FeedMiao (.json) oppure un file OPML (.opml/.xml).',
        };
      }

      const prefsUpdated = restoreBackupExtras(importedExtras) || Boolean(
        importedTheme ||
          importedDesignStyle ||
          importedPalette ||
          importedTextSize ||
          importedFont ||
          importedTtsVoice ||
          importedTtsDeviceVoiceUri !== null ||
          importedTtsRate ||
          importedGitHubRepo ||
          importedNotificationSettings ||
          typeof importedTrackingEnabled === 'boolean'
      );
      const restoredSessionsCount =
        importedRawSessions !== undefined ||
        typeof importedTrackingEnabled === 'boolean'
          ? (onRestoreStats?.(importedRawSessions, importedTrackingEnabled) ?? 0)
          : 0;
      const restoredSavedCount =
        importedSavedArticlesRaw !== undefined
          ? mergeImportedSavedArticles(importedSavedArticlesRaw)
          : 0;
      const restoredTelegramCount =
        Array.isArray(importedTelegramChannelsRaw)
          ? mergeImportedTelegramChannels(importedTelegramChannelsRaw)
          : 0;
      const restoredAmazonCount =
        Array.isArray(importedAmazonProductsRaw)
          ? mergeImportedAmazonProducts(importedAmazonProductsRaw)
          : 0;

      if (
        parsedFeeds.length === 0 &&
        importedCategories.length === 0 &&
        importedDismissedIds.length === 0 &&
        restoredSessionsCount === 0 &&
        restoredSavedCount === 0 &&
        restoredTelegramCount === 0 &&
        restoredAmazonCount === 0 &&
        !prefsUpdated
      ) {
        return {
          ok: false,
          addedCount: 0,
          message: 'Nessun salvataggio valido trovato nel file selezionato.',
        };
      }

      const existingUrls = new Set(feeds.map((f) => feedEndpointKey(f.url)));
      const uniqueToAdd: FeedSource[] = [];
      for (const candidate of parsedFeeds) {
        const key = feedEndpointKey(candidate.url);
        if (existingUrls.has(key)) continue;
        if (feeds.length + uniqueToAdd.length >= 100) break;
        existingUrls.add(key);
        uniqueToAdd.push(candidate);
      }

      if (uniqueToAdd.length > 0) {
        setFeeds((prev) => [...uniqueToAdd, ...prev].slice(0, 100));
      }

      let addedCategoriesCount = 0;
      if (importedCategories.length > 0) {
        const existingCatSet = new Set(
          customCategories.map((c) => c.toLowerCase())
        );
        const toAddCats = importedCategories.filter((cat) => {
          const lower = cat.toLowerCase();
          if (existingCatSet.has(lower)) return false;
          existingCatSet.add(lower);
          return true;
        });
        addedCategoriesCount = toAddCats.length;
        if (toAddCats.length > 0) {
          setCustomCategories((prev) => [...prev, ...toAddCats].slice(0, 30));
        }
      }

      let addedDismissedCount = 0;
      if (importedDismissedIds.length > 0) {
        const existingDismissed = new Set(dismissedSiteIds);
        for (const id of importedDismissedIds) {
          if (!existingDismissed.has(id)) {
            existingDismissed.add(id);
            addedDismissedCount++;
          }
        }
        if (addedDismissedCount > 0) {
          setDismissedSiteIds(Array.from(existingDismissed).slice(-120));
        }
      }

      if (importedTheme) setThemeState(importedTheme);
      if (importedDesignStyle) setDesignStyleState(importedDesignStyle);
      if (importedPalette) setColorPaletteState(importedPalette);
      if (importedTextSize) setTextSizeState(importedTextSize);
      if (importedFont) setFontPresetState(importedFont);
      if (importedTtsVoice) setTtsVoiceState(importedTtsVoice);
      if (importedTtsDeviceVoiceUri !== null) {
        setTtsDeviceVoiceUriState(importedTtsDeviceVoiceUri);
      }
      if (importedTtsRate) setTtsRateState(importedTtsRate);
      if (importedGitHubRepo) saveGitHubRepo(importedGitHubRepo);
      if (importedNotificationSettings) writeNotificationSettings(importedNotificationSettings);

      const parts: string[] = [];
      if (uniqueToAdd.length > 0) {
        parts.push(
          `${uniqueToAdd.length} ${uniqueToAdd.length === 1 ? 'nuovo sito' : 'nuovi siti'}`
        );
      }
      if (addedCategoriesCount > 0) {
        parts.push(
          `${addedCategoriesCount} ${addedCategoriesCount === 1 ? 'categoria' : 'categorie'}`
        );
      }
      if (restoredSavedCount > 0) {
        parts.push(
          `${restoredSavedCount} ${restoredSavedCount === 1 ? 'articolo salvato' : 'articoli salvati'}`
        );
      }
      if (restoredTelegramCount > 0) {
        parts.push(
          `${restoredTelegramCount} ${restoredTelegramCount === 1 ? 'canale Telegram' : 'canali Telegram'}`
        );
      }
      if (restoredAmazonCount > 0) {
        parts.push(
          `${restoredAmazonCount} ${restoredAmazonCount === 1 ? 'prodotto Amazon' : 'prodotti Amazon'}`
        );
      }
      if (restoredSessionsCount > 0) {
        parts.push(
          `${restoredSessionsCount} ${restoredSessionsCount === 1 ? 'lettura salvata' : 'letture salvate'}`
        );
      }
      if (addedDismissedCount > 0) {
        parts.push(
          `${addedDismissedCount} ${addedDismissedCount === 1 ? 'sito nascosto' : 'siti nascosti'}`
        );
      }
      if (prefsUpdated) {
        parts.push('preferenze app');
      }

      if (parts.length > 0) {
        return {
          ok: true,
          addedCount: uniqueToAdd.length,
          message: `Ripristino completato: ${parts.join(', ')}.`,
        };
      }

      return {
        ok: true,
        addedCount: 0,
        message: 'Tutti i salvataggi del backup erano già presenti su questo dispositivo.',
      };
    },
    [feeds, customCategories, dismissedSiteIds]
  );

  const replaceFeeds = useCallback((nextFeeds: FeedSource[]) => {
    setFeeds(nextFeeds.slice(0, 100).map((f) => normalizeFeed(f)));
  }, []);

  const replaceCustomCategories = useCallback((nextCats: string[]) => {
    setCustomCategories(
      nextCats
        .filter((item): item is string => typeof item === 'string')
        .map((s) => s.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 30)
    );
  }, []);

  const replaceDismissedSiteIds = useCallback((nextIds: string[]) => {
    setDismissedSiteIds(
      nextIds
        .filter((item): item is string => typeof item === 'string')
        .map((s) => s.trim().slice(0, 64))
        .filter(Boolean)
        .slice(0, 120)
    );
  }, []);

  return {
    feeds,
    customCategories,
    allCategories,
    addCustomCategory,
    removeCustomCategory,
    dismissedSiteIds,
    dismissSuggestedSite,
    undismissSuggestedSite,
    resetDismissedSites,
    replaceFeeds,
    replaceCustomCategories,
    replaceDismissedSiteIds,
    theme,
    resolvedTheme,
    setTheme: setThemeState,
    designStyle,
    setDesignStyle: setDesignStyleState,
    colorPalette,
    setColorPalette: setColorPaletteState,
    chooseBuiltInPalette,
    personalPalettes,
    textSize,
    setTextSize: setTextSizeState,
    fontPreset,
    setFontPreset: setFontPresetState,
    ttsVoice,
    setTtsVoice: setTtsVoiceState,
    ttsDeviceVoiceUri,
    setTtsDeviceVoiceUri: setTtsDeviceVoiceUriState,
    ttsRate,
    setTtsRate: setTtsRateState,
    requestAddFeed,
    requestEditFeed,
    requestRemoveFeed,
    requestToggleFeed,
    requestUpdateCategory,
    exportBackup,
    importBackupFromText,
  };
}
