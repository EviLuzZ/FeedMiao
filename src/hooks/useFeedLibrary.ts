import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import type { PendingDriveConfirmation } from '../components/ConfirmDriveModal';
import {
  deleteSyncFileFromDrive,
  DriveUnauthorizedError,
  loadFeedsFromDrive,
  saveFeedsToDrive,
  SYNC_FILENAME,
} from '../lib/driveSync';
import {
  AndroidOAuthUnsupportedError,
  clearAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from '../lib/firebase';
import { APP_NAME, APP_VERSION } from '../lib/appInfo';
import { shareNativeBackupFile } from '../lib/clientRss';
import { logAppError } from '../lib/errorLogger';
import type { ReadingSession } from './useReadingStats';
import {
  CATEGORIES,
  isSafeHttpUrl,
  makeSafeFeedId,
  type ColorPalette,
  type FeedSource,
  type FontPreset,
  type TextSize,
  type ThemeMode,
} from '../types/feed';

const LS_THEME_KEY = 'sfoglia_theme_v2';
const LS_PALETTE_KEY = 'sfoglia_palette_v1';
const LS_TEXT_SIZE_KEY = 'sfoglia_text_size_v1';
const LS_FONT_PRESET_KEY = 'sfoglia_font_preset_v1';
const LS_FEEDS_KEY = 'sfoglia_local_feeds_v1';
const LS_CUSTOM_CATEGORIES_KEY = 'sfoglia_custom_categories_v1';
const LS_DISMISSED_SITES_KEY = 'sfoglia_dismissed_sites_v1';

const VALID_THEMES: readonly ThemeMode[] = ['light', 'dark', 'auto'];
const VALID_PALETTES: readonly ColorPalette[] = ['violet', 'sage', 'ocean', 'terracotta', 'graphite'];
const VALID_TEXT_SIZES: readonly TextSize[] = ['sm', 'md', 'lg', 'xl'];
const VALID_FONT_PRESETS: readonly FontPreset[] = ['outfit', 'jakarta', 'manrope', 'lora'];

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
  const safeUrl = isSafeHttpUrl(input.url)
    ? input.url.trim().slice(0, 1000)
    : 'https://example.com/feed';
  const safeSiteUrl = isSafeHttpUrl(input.siteUrl)
    ? input.siteUrl.trim().slice(0, 1000)
    : safeUrl;
  const safeFavicon = isSafeHttpUrl(input.faviconUrl)
    ? input.faviconUrl.trim().slice(0, 1000)
    : '';
  return {
    id: input.id && input.id.trim() ? input.id.trim() : makeSafeFeedId(safeUrl),
    name: (input.name || 'Sito RSS').trim().slice(0, 120) || 'Sito RSS',
    url: safeUrl,
    siteUrl: safeSiteUrl,
    category: (input.category || 'Notizie').trim().slice(0, 40) || 'Notizie',
    faviconUrl: safeFavicon,
    enabled: input.enabled !== false,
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
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [feeds, setFeeds] = useState<FeedSource[]>(() => readLocalFeeds());
  const [customCategories, setCustomCategories] = useState<string[]>(() =>
    readCustomCategories()
  );
  const [dismissedSiteIds, setDismissedSiteIds] = useState<string[]>(() =>
    readDismissedSiteIds()
  );
  const [driveFileId, setDriveFileId] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [hasUnsyncedLocalChanges, setHasUnsyncedLocalChanges] = useState(false);

  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingDriveConfirmation | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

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
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(LS_THEME_KEY, theme);
    } catch {
      // Ignore storage error
    }
  }, [theme, resolvedTheme]);

  // Apply global color palette via root data attribute
  useEffect(() => {
    document.documentElement.dataset.palette = colorPalette;
    try {
      localStorage.setItem(LS_PALETTE_KEY, colorPalette);
    } catch {
      // Ignore storage error
    }
  }, [colorPalette]);

  // Sync browser theme-color and Android native system bar colors/icons
  useEffect(() => {
    const paletteBarColors: Record<ColorPalette, { light: string; dark: string }> = {
      violet: { light: '#F5F0FB', dark: '#190D2B' },
      sage: { light: '#F1F7F4', dark: '#0C1B15' },
      ocean: { light: '#F0F5FA', dark: '#0B1626' },
      terracotta: { light: '#FAF3EF', dark: '#1D0E0B' },
      graphite: { light: '#F4F4F5', dark: '#111114' },
    };
    const isDark = resolvedTheme === 'dark';
    const colors = paletteBarColors[colorPalette] || paletteBarColors.violet;
    const barHex = isDark ? colors.dark : colors.light;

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
  }, [colorPalette, resolvedTheme]);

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

  const handleUnauthorized = useCallback(() => {
    clearAccessToken();
    setToken(null);
    setNeedsAuth(true);
    setPendingConfirmation(null);
    setHasUnsyncedLocalChanges(false);
    setAuthNotice(
      'La sessione di Google Drive è scaduta. Accedi nuovamente con Google per sincronizzare.'
    );
  }, []);

  const reloadFromDrive = useCallback(
    async (activeToken: string) => {
      setDriveLoading(true);
      setDriveError(null);
      try {
        const loaded = await loadFeedsFromDrive(activeToken);
        setDriveFileId(loaded.fileId);
        setLastSyncedAt(loaded.modifiedTime);

        const localFeeds = readLocalFeeds();
        const driveUrls = new Set(loaded.feeds.map((f) => f.url.toLowerCase()));
        const localOnly = localFeeds.filter(
          (f) => !driveUrls.has(f.url.toLowerCase())
        );

        if (loaded.feeds.length > 0 && localOnly.length === 0) {
          setFeeds(loaded.feeds);
          setHasUnsyncedLocalChanges(false);
        } else if (loaded.feeds.length > 0 && localOnly.length > 0) {
          setFeeds([...localOnly, ...loaded.feeds]);
          setHasUnsyncedLocalChanges(true);
        } else if (loaded.feeds.length === 0 && localOnly.length > 0) {
          setFeeds(localOnly);
          setHasUnsyncedLocalChanges(true);
        } else {
          setFeeds([]);
          setHasUnsyncedLocalChanges(false);
        }

        if (loaded.theme) {
          setThemeState(loaded.theme);
        }
      } catch (err) {
        if (err instanceof DriveUnauthorizedError) {
          handleUnauthorized();
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Impossibile leggere i tuoi siti da Google Drive.';
        setDriveError(msg);
        logAppError({
          source: 'drive',
          message: msg,
        });
      } finally {
        setDriveLoading(false);
      }
    },
    [handleUnauthorized]
  );

  // Auth state observer
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  // Load saved sites from Google Drive immediately after sign-in
  useEffect(() => {
    if (!needsAuth && token) {
      reloadFromDrive(token);
    }
  }, [needsAuth, token, reloadFromDrive]);

  const signIn = useCallback(async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setToken(result.accessToken);
      setNeedsAuth(false);
    } catch (err) {
      if (err instanceof AndroidOAuthUnsupportedError) {
        setAuthNotice(err.message);
        return;
      }
      const msg = err instanceof Error ? err.message : '';
      if (
        msg.includes('popup-closed-by-user') ||
        msg.includes('cancelled-popup-request')
      ) {
        setAuthNotice('Accesso annullato. Puoi riprovare quando vuoi.');
      } else {
        setAuthNotice(
          'Accesso non riuscito o bloccato dal browser. Consenti i pop-up e riprova.'
        );
        logAppError({
          source: 'drive',
          message: msg || 'Accesso Google non riuscito.',
        });
      }
    } finally {
      setIsLoggingIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    await logout();
    setUser(null);
    setToken(null);
    setNeedsAuth(true);
    setDriveFileId(null);
    setLastSyncedAt(null);
    setDriveError(null);
    setHasUnsyncedLocalChanges(false);
    setPendingConfirmation(null);
  }, []);

  // Commit a confirmed feed list change to Google Drive
  const commitFeedsToDrive = useCallback(
    async (nextFeeds: FeedSource[], nextTheme: ThemeMode = theme) => {
      if (!token) {
        handleUnauthorized();
        return;
      }
      const saved = await saveFeedsToDrive(token, driveFileId, nextFeeds, nextTheme);
      setDriveFileId(saved.fileId);
      setLastSyncedAt(saved.modifiedTime);
      setFeeds(nextFeeds);
      setThemeState(nextTheme);
      setHasUnsyncedLocalChanges(false);
    },
    [token, driveFileId, theme, handleUnauthorized]
  );

  // Sync local feeds to Google Drive with explicit user confirmation
  const requestSyncLocalToDrive = useCallback(() => {
    if (!token) return;
    setConfirmError(null);
    setPendingConfirmation({
      title: 'Sincronizza i tuoi siti su Google Drive',
      description: driveFileId
        ? `Vuoi aggiornare il file "${SYNC_FILENAME}" su Google Drive con tutti i ${feeds.length} siti presenti su questo dispositivo?`
        : `Vuoi creare il file "${SYNC_FILENAME}" nel tuo spazio privato su Google Drive con questi ${feeds.length} siti?`,
      items: feeds.map((f) => `${f.name} (${f.category})`),
      confirmLabel: 'Salva su Drive',
      destructive: false,
      onConfirm: async () => {
        await commitFeedsToDrive(feeds);
      },
    });
  }, [token, driveFileId, feeds, commitFeedsToDrive]);

  // Add feed: immediate in local mode, explicit confirmation when synced to Google Drive
  const requestAddFeed = useCallback(
    (
      input: Omit<FeedSource, 'id' | 'enabled'> & { id?: string },
      onSuccess?: () => void
    ) => {
      const nextItem = normalizeFeed(input);
      if (feeds.some((f) => f.url.toLowerCase() === nextItem.url.toLowerCase())) {
        onSuccess?.();
        return;
      }
      const nextFeeds = [nextItem, ...feeds];

      if (!token) {
        setFeeds(nextFeeds);
        onSuccess?.();
        return;
      }

      setConfirmError(null);
      setPendingConfirmation({
        title: 'Salva nuovo sito su Google Drive',
        description: driveFileId
          ? `Vuoi aggiornare il file "${SYNC_FILENAME}" nel tuo Google Drive aggiungendo questo sito?`
          : `Vuoi creare il file "${SYNC_FILENAME}" nel tuo spazio privato su Google Drive con questo sito?`,
        items: [`${nextItem.name} (${nextItem.category}) — ${nextItem.url}`],
        confirmLabel: 'Conferma e salva',
        destructive: false,
        onConfirm: async () => {
          await commitFeedsToDrive(nextFeeds);
          onSuccess?.();
        },
      });
    },
    [feeds, token, driveFileId, commitFeedsToDrive]
  );

  const requestRemoveFeed = useCallback(
    (feed: FeedSource) => {
      const nextFeeds = feeds.filter((f) => f.id !== feed.id);

      if (!token) {
        setFeeds(nextFeeds);
        return;
      }

      setConfirmError(null);
      setPendingConfirmation({
        title: 'Rimuovi sito da Google Drive',
        description: `Vuoi rimuovere "${feed.name}" dal file "${SYNC_FILENAME}" su Google Drive? La modifica sarà sincronizzata su tutti i tuoi dispositivi.`,
        items: [`${feed.name} — ${feed.url}`],
        confirmLabel: 'Rimuovi sito',
        destructive: true,
        onConfirm: async () => {
          await commitFeedsToDrive(nextFeeds);
        },
      });
    },
    [feeds, token, commitFeedsToDrive]
  );

  const requestToggleFeed = useCallback(
    (feed: FeedSource) => {
      const nextEnabled = !feed.enabled;
      const nextFeeds = feeds.map((f) =>
        f.id === feed.id ? { ...f, enabled: nextEnabled } : f
      );

      if (!token) {
        setFeeds(nextFeeds);
        return;
      }

      setConfirmError(null);
      setPendingConfirmation({
        title: nextEnabled ? 'Riattiva fonte su Drive' : 'Metti in pausa fonte su Drive',
        description: `Vuoi aggiornare "${SYNC_FILENAME}" su Google Drive per ${
          nextEnabled ? 'riattivare' : 'mettere in pausa'
        } "${feed.name}"?`,
        confirmLabel: 'Conferma modifica',
        destructive: false,
        onConfirm: async () => {
          await commitFeedsToDrive(nextFeeds);
        },
      });
    },
    [feeds, token, commitFeedsToDrive]
  );

  const requestUpdateCategory = useCallback(
    (feed: FeedSource, nextCategory: string) => {
      if (feed.category === nextCategory) return;
      const nextFeeds = feeds.map((f) =>
        f.id === feed.id ? { ...f, category: nextCategory } : f
      );

      if (!token) {
        setFeeds(nextFeeds);
        return;
      }

      setConfirmError(null);
      setPendingConfirmation({
        title: 'Aggiorna categoria su Drive',
        description: `Vuoi spostare "${feed.name}" nella categoria "${nextCategory}" nel file "${SYNC_FILENAME}" su Google Drive?`,
        confirmLabel: 'Conferma modifica',
        destructive: false,
        onConfirm: async () => {
          await commitFeedsToDrive(nextFeeds);
        },
      });
    },
    [feeds, token, commitFeedsToDrive]
  );

  const requestDeleteAllFromDrive = useCallback(() => {
    if (!driveFileId || !token) return;
    setConfirmError(null);
    setPendingConfirmation({
      title: 'Elimina elenco salvato da Google Drive',
      description: `Sei sicuro di voler eliminare definitivamente il file "${SYNC_FILENAME}" (${feeds.length} ${
        feeds.length === 1 ? 'sito' : 'siti'
      }) dal tuo Google Drive? L’azione non può essere annullata.`,
      items: feeds.map((f) => f.name),
      confirmLabel: 'Elimina da Drive',
      destructive: true,
      onConfirm: async () => {
        if (!token) {
          handleUnauthorized();
          return;
        }
        await deleteSyncFileFromDrive(token, driveFileId);
        setDriveFileId(null);
        setLastSyncedAt(null);
        setFeeds([]);
        setHasUnsyncedLocalChanges(false);
      },
    });
  }, [driveFileId, feeds, token, handleUnauthorized]);

  const executePendingConfirmation = useCallback(async () => {
    if (!pendingConfirmation) return;
    setConfirmBusy(true);
    setConfirmError(null);
    try {
      await pendingConfirmation.onConfirm();
      setPendingConfirmation(null);
    } catch (err) {
      if (err instanceof DriveUnauthorizedError) {
        handleUnauthorized();
        return;
      }
      const msg =
        err instanceof Error
          ? err.message
          : 'Errore durante l’aggiornamento su Google Drive.';
      setConfirmError(msg);
      logAppError({
        source: 'drive',
        message: msg,
      });
    } finally {
      setConfirmBusy(false);
    }
  }, [pendingConfirmation, handleUnauthorized]);

  const cancelPendingConfirmation = useCallback(() => {
    if (confirmBusy) return;
    setPendingConfirmation(null);
    setConfirmError(null);
  }, [confirmBusy]);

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
      const payload = {
        version: 2,
        app: APP_NAME,
        appVersion: APP_VERSION,
        exportedAt: now.toISOString(),
        feeds,
        customCategories,
        dismissedSiteIds,
        theme,
        colorPalette,
        textSize,
        fontPreset,
        readingSessions: extra?.readingSessions ?? [],
        trackingEnabled:
          typeof extra?.trackingEnabled === 'boolean'
            ? extra.trackingEnabled
            : true,
      };
      const json = JSON.stringify(payload, null, 2);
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
    [feeds, customCategories, dismissedSiteIds, theme, colorPalette, textSize, fontPreset]
  );

  const importBackupFromText = useCallback(
    (
      rawText: string,
      onRestoreStats?: (sessions: unknown, trackingEnabled?: boolean) => number
    ): { ok: boolean; addedCount: number; message: string } => {
      if (rawText.length > 2_000_000) {
        return {
          ok: false,
          addedCount: 0,
          message: 'Il file selezionato supera la dimensione massima consentita (2 MB).',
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
      let importedPalette: ColorPalette | null = null;
      let importedTextSize: TextSize | null = null;
      let importedFont: FontPreset | null = null;
      let importedRawSessions: unknown = undefined;
      let importedTrackingEnabled: boolean | undefined = undefined;

      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        try {
          const parsed = JSON.parse(trimmed) as unknown;
          let rawList: unknown[] | null = null;

          if (Array.isArray(parsed)) {
            rawList = parsed;
          } else if (parsed && typeof parsed === 'object') {
            const obj = parsed as Record<string, unknown>;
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

      const prefsUpdated = Boolean(
        importedTheme ||
          importedPalette ||
          importedTextSize ||
          importedFont ||
          typeof importedTrackingEnabled === 'boolean'
      );
      const restoredSessionsCount =
        importedRawSessions !== undefined ||
        typeof importedTrackingEnabled === 'boolean'
          ? (onRestoreStats?.(importedRawSessions, importedTrackingEnabled) ?? 0)
          : 0;

      if (
        parsedFeeds.length === 0 &&
        importedCategories.length === 0 &&
        restoredSessionsCount === 0 &&
        !prefsUpdated
      ) {
        return {
          ok: false,
          addedCount: 0,
          message: 'Nessun salvataggio valido trovato nel file selezionato.',
        };
      }

      const existingUrls = new Set(feeds.map((f) => f.url.toLowerCase()));
      const uniqueToAdd: FeedSource[] = [];
      for (const candidate of parsedFeeds) {
        const key = candidate.url.toLowerCase();
        if (existingUrls.has(key)) continue;
        if (feeds.length + uniqueToAdd.length >= 100) break;
        existingUrls.add(key);
        uniqueToAdd.push(candidate);
      }

      if (uniqueToAdd.length > 0) {
        setFeeds((prev) => [...uniqueToAdd, ...prev].slice(0, 100));
        if (token) {
          setHasUnsyncedLocalChanges(true);
        }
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

      if (importedDismissedIds.length > 0) {
        setDismissedSiteIds((prev) => {
          const merged = new Set(prev);
          for (const id of importedDismissedIds) merged.add(id);
          return Array.from(merged).slice(-120);
        });
      }

      if (importedTheme) setThemeState(importedTheme);
      if (importedPalette) setColorPaletteState(importedPalette);
      if (importedTextSize) setTextSizeState(importedTextSize);
      if (importedFont) setFontPresetState(importedFont);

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
      if (restoredSessionsCount > 0) {
        parts.push(
          `${restoredSessionsCount} ${restoredSessionsCount === 1 ? 'lettura salvata' : 'letture salvate'}`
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
    [feeds, customCategories, token]
  );

  return {
    isCheckingAuth,
    needsAuth,
    user,
    token,
    isLoggingIn,
    authNotice,
    feeds,
    customCategories,
    allCategories,
    addCustomCategory,
    removeCustomCategory,
    dismissedSiteIds,
    dismissSuggestedSite,
    undismissSuggestedSite,
    resetDismissedSites,
    driveFileId,
    lastSyncedAt,
    driveLoading,
    driveError,
    hasUnsyncedLocalChanges,
    theme,
    resolvedTheme,
    setTheme: setThemeState,
    colorPalette,
    setColorPalette: setColorPaletteState,
    textSize,
    setTextSize: setTextSizeState,
    fontPreset,
    setFontPreset: setFontPresetState,
    pendingConfirmation,
    confirmBusy,
    confirmError,
    signIn,
    signOut,
    reloadFromDrive: () => (token ? reloadFromDrive(token) : Promise.resolve()),
    requestSyncLocalToDrive,
    requestAddFeed,
    requestRemoveFeed,
    requestToggleFeed,
    requestUpdateCategory,
    requestDeleteAllFromDrive,
    executePendingConfirmation,
    cancelPendingConfirmation,
    exportBackup,
    importBackupFromText,
  };
}
