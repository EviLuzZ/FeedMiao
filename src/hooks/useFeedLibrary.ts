import { useCallback, useEffect, useState } from 'react';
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
  clearAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from '../lib/firebase';
import {
  isSafeHttpUrl,
  makeSafeFeedId,
  type FeedSource,
  type ThemeMode,
} from '../types/feed';

const LS_THEME_KEY = 'sfoglia_theme_v2';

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

export function useFeedLibrary() {
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [feeds, setFeeds] = useState<FeedSource[]>([]);
  const [driveFileId, setDriveFileId] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingDriveConfirmation | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const [theme, setThemeState] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem(LS_THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  // Apply Tailwind v4 .dark class
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(LS_THEME_KEY, theme);
    } catch {
      // Ignore storage error
    }
  }, [theme]);

  const handleUnauthorized = useCallback(() => {
    clearAccessToken();
    setToken(null);
    setNeedsAuth(true);
    setPendingConfirmation(null);
    setAuthNotice(
      'La sessione di Google Drive è scaduta. Accedi nuovamente con Google per continuare.'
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
        setFeeds(loaded.feeds);
        if (loaded.theme) {
          setThemeState(loaded.theme);
        }
      } catch (err) {
        if (err instanceof DriveUnauthorizedError) {
          handleUnauthorized();
          return;
        }
        setDriveError(
          err instanceof Error
            ? err.message
            : 'Impossibile leggere i tuoi siti da Google Drive.'
        );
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
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setAuthNotice('Accesso annullato. Puoi riprovare quando vuoi.');
      } else {
        setAuthNotice(
          'Accesso non riuscito o bloccato dal browser. Consenti i pop-up e riprova.'
        );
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
    setFeeds([]);
    setDriveFileId(null);
    setLastSyncedAt(null);
    setDriveError(null);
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
    },
    [token, driveFileId, theme, handleUnauthorized]
  );

  // Explicit confirmation handlers (no silent Drive mutations)
  const requestAddFeed = useCallback(
    (
      input: Omit<FeedSource, 'id' | 'enabled'> & { id?: string },
      onSuccess?: () => void
    ) => {
      const nextItem = normalizeFeed(input);
      if (feeds.some((f) => f.url.toLowerCase() === nextItem.url.toLowerCase())) {
        return;
      }
      const nextFeeds = [nextItem, ...feeds];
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
    [feeds, driveFileId, commitFeedsToDrive]
  );

  const requestRemoveFeed = useCallback(
    (feed: FeedSource) => {
      const nextFeeds = feeds.filter((f) => f.id !== feed.id);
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
    [feeds, commitFeedsToDrive]
  );

  const requestToggleFeed = useCallback(
    (feed: FeedSource) => {
      const nextEnabled = !feed.enabled;
      const nextFeeds = feeds.map((f) =>
        f.id === feed.id ? { ...f, enabled: nextEnabled } : f
      );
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
    [feeds, commitFeedsToDrive]
  );

  const requestUpdateCategory = useCallback(
    (feed: FeedSource, nextCategory: string) => {
      if (feed.category === nextCategory) return;
      const nextFeeds = feeds.map((f) =>
        f.id === feed.id ? { ...f, category: nextCategory } : f
      );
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
    [feeds, commitFeedsToDrive]
  );

  const requestDeleteAllFromDrive = useCallback(() => {
    if (!driveFileId) return;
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
      setConfirmError(
        err instanceof Error
          ? err.message
          : 'Errore durante l’aggiornamento su Google Drive.'
      );
    } finally {
      setConfirmBusy(false);
    }
  }, [pendingConfirmation, handleUnauthorized]);

  const cancelPendingConfirmation = useCallback(() => {
    if (confirmBusy) return;
    setPendingConfirmation(null);
    setConfirmError(null);
  }, [confirmBusy]);

  return {
    isCheckingAuth,
    needsAuth,
    user,
    token,
    isLoggingIn,
    authNotice,
    feeds,
    driveFileId,
    lastSyncedAt,
    driveLoading,
    driveError,
    theme,
    setTheme: setThemeState,
    pendingConfirmation,
    confirmBusy,
    confirmError,
    signIn,
    signOut,
    reloadFromDrive: () => (token ? reloadFromDrive(token) : Promise.resolve()),
    requestAddFeed,
    requestRemoveFeed,
    requestToggleFeed,
    requestUpdateCategory,
    requestDeleteAllFromDrive,
    executePendingConfirmation,
    cancelPendingConfirmation,
  };
}
