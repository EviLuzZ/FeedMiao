import { useCallback, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import type { FeedSource } from '../types/feed';
import type { AmazonProduct } from '../lib/amazon';
import {
  ensureUserProfileDoc,
  fetchAllCloudData,
  serializeAmazonProduct,
  serializeFeed,
  serializePreferences,
  serializeSavedArticle,
  serializeTelegramChannel,
  subscribeCloudSync,
  syncCollectionDiff,
  writePreferencesToCloud,
  type CloudPreferencesPayload,
  type CloudSnapshotData,
} from '../lib/cloudSync';
import { auth, googleProvider } from '../lib/firebase';
import type { SavedArticle } from '../lib/savedArticles';
import type { TelegramChannel } from '../lib/telegram';

export type CloudSyncStatus = 'signed_out' | 'connecting' | 'syncing' | 'synced' | 'error';

export interface CloudSyncLocalState {
  preferences: CloudPreferencesPayload;
  feeds: FeedSource[];
  savedArticles: SavedArticle[];
  telegramChannels: TelegramChannel[];
  amazonProducts: AmazonProduct[];
}

export interface CloudSyncApplyHandlers {
  applyPreferences: (prefs: CloudPreferencesPayload) => void;
  applyFeeds: (feeds: FeedSource[]) => void;
  applySavedArticles: (items: SavedArticle[]) => void;
  applyTelegramChannels: (channels: TelegramChannel[]) => void;
  applyAmazonProducts: (products: AmazonProduct[]) => void;
}

const DEBOUNCE_MS = 1300;
const LS_CLOUD_ENABLED_KEY = 'feedmiao_cloud_sync_enabled_v1';

function buildFeedMap(uid: string, feeds: FeedSource[]) {
  const map = new Map<
    string,
    { sig: string; data: Record<string, unknown>; immutableKeys: string[] }
  >();
  for (const feed of feeds.slice(0, 100)) {
    const serialized = serializeFeed(uid, feed);
    const sig = JSON.stringify(serialized.data);
    map.set(serialized.docId, {
      sig,
      data: serialized.data,
      immutableKeys: ['ownerId', 'feedId'],
    });
  }
  return map;
}

function buildSavedMap(uid: string, items: SavedArticle[]) {
  const map = new Map<
    string,
    { sig: string; data: Record<string, unknown>; immutableKeys: string[] }
  >();
  for (const item of items.slice(0, 200)) {
    const serialized = serializeSavedArticle(uid, item);
    if (!serialized) continue;
    const sig = JSON.stringify(serialized.data);
    map.set(serialized.docId, {
      sig,
      data: serialized.data,
      immutableKeys: ['ownerId', 'articleKey'],
    });
  }
  return map;
}

function buildTelegramMap(uid: string, channels: TelegramChannel[]) {
  const map = new Map<
    string,
    { sig: string; data: Record<string, unknown>; immutableKeys: string[] }
  >();
  for (const ch of channels.slice(0, 25)) {
    const serialized = serializeTelegramChannel(uid, ch);
    if (!serialized) continue;
    const sig = JSON.stringify(serialized.data);
    map.set(serialized.docId, {
      sig,
      data: serialized.data,
      immutableKeys: ['ownerId', 'channelId'],
    });
  }
  return map;
}

function buildAmazonMap(uid: string, products: AmazonProduct[]) {
  const map = new Map<
    string,
    { sig: string; data: Record<string, unknown>; immutableKeys: string[] }
  >();
  for (const p of products.slice(0, 40)) {
    const serialized = serializeAmazonProduct(uid, p);
    if (!serialized) continue;
    const sig = JSON.stringify(serialized.data);
    map.set(serialized.docId, {
      sig,
      data: serialized.data,
      immutableKeys: ['ownerId', 'productId'],
    });
  }
  return map;
}

function mergeByKey<T>(
  cloudList: T[],
  localList: T[],
  getKey: (item: T) => string,
  maxItems: number
): T[] {
  const map = new Map<string, T>();
  for (const item of localList) {
    map.set(getKey(item), item);
  }
  // Cloud items win on conflict during initial connect
  for (const item of cloudList) {
    map.set(getKey(item), item);
  }
  return Array.from(map.values()).slice(0, maxItems);
}

function readCloudEnabledPref(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(LS_CLOUD_ENABLED_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function useCloudSync(
  localState: CloudSyncLocalState,
  handlers: CloudSyncApplyHandlers
) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [autoSyncEnabled, setAutoSyncEnabledState] = useState<boolean>(() =>
    readCloudEnabledPref()
  );
  const [status, setStatus] = useState<CloudSyncStatus>('signed_out');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const localStateRef = useRef(localState);
  localStateRef.current = localState;
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const readyToPushRef = useRef(false);
  const prefsExistRemoteRef = useRef(false);
  const lastPrefsSigRef = useRef('');
  const lastFeedSigsRef = useRef<Map<string, string>>(new Map());
  const lastSavedSigsRef = useRef<Map<string, string>>(new Map());
  const lastTelegramSigsRef = useRef<Map<string, string>>(new Map());
  const lastAmazonSigsRef = useRef<Map<string, string>>(new Map());
  const pushTimerRef = useRef<number | null>(null);
  const activePushCountRef = useRef(0);

  const setAutoSyncEnabled = useCallback((enabled: boolean) => {
    setAutoSyncEnabledState(enabled);
    try {
      window.localStorage.setItem(LS_CLOUD_ENABLED_KEY, enabled ? 'true' : 'false');
    } catch {
      // Ignore storage error
    }
  }, []);

  const formatUserError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err);
    if (raw.includes('popup-closed-by-user')) {
      return 'Accesso annullato prima del completamento.';
    }
    if (raw.includes('popup-blocked')) {
      return 'Il browser ha bloccato la finestra di accesso Google. Consenti i popup e riprova.';
    }
    if (raw.includes('Quota exceeded') || raw.includes('Free daily')) {
      return 'Quota giornaliera gratuita raggiunta. La sincronizzazione riprenderà domani.';
    }
    if (raw.includes('client is offline') || raw.includes('network-request-failed')) {
      return 'Connessione assente: i dati restano salvati in locale e si sincronizzeranno quando torni online.';
    }
    if (raw.includes('Missing or insufficient permissions') || raw.includes('PERMISSION_DENIED')) {
      return 'Permessi insufficienti per la sincronizzazione cloud. Riprova ad accedere.';
    }
    return 'Si è verificato un errore durante la sincronizzazione cloud.';
  };

  const pushChangesNow = useCallback(async (uid: string) => {
    const current = localStateRef.current;
    activePushCountRef.current += 1;
    setStatus('syncing');
    setErrorMessage(null);

    try {
      const prefsSerialized = JSON.stringify(serializePreferences(uid, current.preferences));
      if (prefsSerialized !== lastPrefsSigRef.current) {
        await writePreferencesToCloud(uid, current.preferences, prefsExistRemoteRef.current);
        prefsExistRemoteRef.current = true;
        lastPrefsSigRef.current = prefsSerialized;
      }

      const feedMap = buildFeedMap(uid, current.feeds);
      lastFeedSigsRef.current = await syncCollectionDiff(
        uid,
        'feeds',
        feedMap,
        lastFeedSigsRef.current
      );

      const savedMap = buildSavedMap(uid, current.savedArticles);
      lastSavedSigsRef.current = await syncCollectionDiff(
        uid,
        'saved',
        savedMap,
        lastSavedSigsRef.current
      );

      const tgMap = buildTelegramMap(uid, current.telegramChannels);
      lastTelegramSigsRef.current = await syncCollectionDiff(
        uid,
        'telegram',
        tgMap,
        lastTelegramSigsRef.current
      );

      const amzMap = buildAmazonMap(uid, current.amazonProducts);
      lastAmazonSigsRef.current = await syncCollectionDiff(
        uid,
        'amazon',
        amzMap,
        lastAmazonSigsRef.current
      );

      setLastSyncedAt(new Date().toISOString());
      setStatus('synced');
    } catch (err) {
      setErrorMessage(formatUserError(err));
      setStatus('error');
    } finally {
      activePushCountRef.current = Math.max(0, activePushCountRef.current - 1);
    }
  }, []);

  // Auth state listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        readyToPushRef.current = false;
        prefsExistRemoteRef.current = false;
        lastPrefsSigRef.current = '';
        lastFeedSigsRef.current = new Map();
        lastSavedSigsRef.current = new Map();
        lastTelegramSigsRef.current = new Map();
        lastAmazonSigsRef.current = new Map();
        setStatus('signed_out');
        setErrorMessage(null);
      }
    });
    return unsub;
  }, []);

  // Initial merge + live onSnapshot listeners (strictly gated on authReady && user && autoSyncEnabled)
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid || !user || !autoSyncEnabled) {
      readyToPushRef.current = false;
      if (authReady && uid && !autoSyncEnabled) {
        setStatus('synced');
      }
      return;
    }

    let cancelled = false;
    let unsubSnapshots: (() => void) | null = null;
    readyToPushRef.current = false;
    setStatus('connecting');
    setErrorMessage(null);

    const bootstrap = async () => {
      try {
        await ensureUserProfileDoc(user);
        if (cancelled) return;

        const remote: CloudSnapshotData = await fetchAllCloudData(uid);
        if (cancelled) return;

        const local = localStateRef.current;

        // Record remote baseline signatures so initial push only sends local-only differences
        prefsExistRemoteRef.current = remote.preferences !== null;
        if (remote.preferences) {
          lastPrefsSigRef.current = JSON.stringify(serializePreferences(uid, remote.preferences));
          handlersRef.current.applyPreferences(remote.preferences);
        }

        const remoteFeedMap = buildFeedMap(uid, remote.feeds);
        lastFeedSigsRef.current = new Map(
          Array.from(remoteFeedMap.entries()).map(([k, v]) => [k, v.sig])
        );
        const mergedFeeds = mergeByKey(remote.feeds, local.feeds, (f) => f.url.toLowerCase(), 100);
        if (remote.feeds.length > 0) {
          handlersRef.current.applyFeeds(mergedFeeds);
        }

        const remoteSavedMap = buildSavedMap(uid, remote.savedArticles);
        lastSavedSigsRef.current = new Map(
          Array.from(remoteSavedMap.entries()).map(([k, v]) => [k, v.sig])
        );
        const mergedSaved = mergeByKey(
          remote.savedArticles,
          local.savedArticles,
          (a) => a.articleKey,
          200
        );
        mergedSaved.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
        if (remote.savedArticles.length > 0) {
          handlersRef.current.applySavedArticles(mergedSaved);
        }

        const remoteTgMap = buildTelegramMap(uid, remote.telegramChannels);
        lastTelegramSigsRef.current = new Map(
          Array.from(remoteTgMap.entries()).map(([k, v]) => [k, v.sig])
        );
        const mergedTg = mergeByKey(
          remote.telegramChannels,
          local.telegramChannels,
          (c) => c.id,
          25
        );
        if (remote.telegramChannels.length > 0) {
          handlersRef.current.applyTelegramChannels(mergedTg);
        }

        const remoteAmzMap = buildAmazonMap(uid, remote.amazonProducts);
        lastAmazonSigsRef.current = new Map(
          Array.from(remoteAmzMap.entries()).map(([k, v]) => [k, v.sig])
        );
        const mergedAmz = mergeByKey(
          remote.amazonProducts,
          local.amazonProducts,
          (p) => p.id,
          40
        );
        if (remote.amazonProducts.length > 0) {
          handlersRef.current.applyAmazonProducts(mergedAmz);
        }

        // Push any local-only items / initial preferences to Firestore
        localStateRef.current = {
          preferences: remote.preferences ?? local.preferences,
          feeds: mergedFeeds,
          savedArticles: mergedSaved,
          telegramChannels: mergedTg,
          amazonProducts: mergedAmz,
        };
        await pushChangesNow(uid);
        if (cancelled) return;

        readyToPushRef.current = true;

        // Subscribe to real-time updates from other devices (never writes back inside onSnapshot)
        unsubSnapshots = subscribeCloudSync(uid, {
          onPreferences: (prefs) => {
            if (!prefs) return;
            const sig = JSON.stringify(serializePreferences(uid, prefs));
            prefsExistRemoteRef.current = true;
            if (sig === lastPrefsSigRef.current) return;
            lastPrefsSigRef.current = sig;
            handlersRef.current.applyPreferences(prefs);
            setLastSyncedAt(new Date().toISOString());
          },
          onFeeds: (feeds) => {
            const nextMap = buildFeedMap(uid, feeds);
            const sigsMatch =
              nextMap.size === lastFeedSigsRef.current.size &&
              Array.from(nextMap.entries()).every(
                ([k, v]) => lastFeedSigsRef.current.get(k) === v.sig
              );
            if (sigsMatch) return;
            lastFeedSigsRef.current = new Map(
              Array.from(nextMap.entries()).map(([k, v]) => [k, v.sig])
            );
            handlersRef.current.applyFeeds(feeds);
            setLastSyncedAt(new Date().toISOString());
          },
          onSaved: (items) => {
            const nextMap = buildSavedMap(uid, items);
            const sigsMatch =
              nextMap.size === lastSavedSigsRef.current.size &&
              Array.from(nextMap.entries()).every(
                ([k, v]) => lastSavedSigsRef.current.get(k) === v.sig
              );
            if (sigsMatch) return;
            lastSavedSigsRef.current = new Map(
              Array.from(nextMap.entries()).map(([k, v]) => [k, v.sig])
            );
            handlersRef.current.applySavedArticles(items);
            setLastSyncedAt(new Date().toISOString());
          },
          onTelegram: (channels) => {
            const nextMap = buildTelegramMap(uid, channels);
            const sigsMatch =
              nextMap.size === lastTelegramSigsRef.current.size &&
              Array.from(nextMap.entries()).every(
                ([k, v]) => lastTelegramSigsRef.current.get(k) === v.sig
              );
            if (sigsMatch) return;
            lastTelegramSigsRef.current = new Map(
              Array.from(nextMap.entries()).map(([k, v]) => [k, v.sig])
            );
            handlersRef.current.applyTelegramChannels(channels);
            setLastSyncedAt(new Date().toISOString());
          },
          onAmazon: (products) => {
            const nextMap = buildAmazonMap(uid, products);
            const sigsMatch =
              nextMap.size === lastAmazonSigsRef.current.size &&
              Array.from(nextMap.entries()).every(
                ([k, v]) => lastAmazonSigsRef.current.get(k) === v.sig
              );
            if (sigsMatch) return;
            lastAmazonSigsRef.current = new Map(
              Array.from(nextMap.entries()).map(([k, v]) => [k, v.sig])
            );
            handlersRef.current.applyAmazonProducts(products);
            setLastSyncedAt(new Date().toISOString());
          },
          onError: (err) => {
            setErrorMessage(formatUserError(err));
            setStatus('error');
          },
        });
      } catch (err) {
        if (cancelled) return;
        setErrorMessage(formatUserError(err));
        setStatus('error');
      }
    };

    void bootstrap();

    return () => {
      cancelled = true;
      readyToPushRef.current = false;
      if (pushTimerRef.current !== null) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
      if (unsubSnapshots) unsubSnapshots();
    };
  }, [authReady, uid, user, autoSyncEnabled, pushChangesNow]);

  // Debounced outgoing diff sync when local state changes
  useEffect(() => {
    if (!authReady || !uid || !autoSyncEnabled || !readyToPushRef.current) {
      return;
    }
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
    }
    pushTimerRef.current = window.setTimeout(() => {
      pushTimerRef.current = null;
      if (readyToPushRef.current && uid) {
        void pushChangesNow(uid);
      }
    }, DEBOUNCE_MS);

    return () => {
      if (pushTimerRef.current !== null) {
        window.clearTimeout(pushTimerRef.current);
        pushTimerRef.current = null;
      }
    };
  }, [
    authReady,
    uid,
    autoSyncEnabled,
    localState.preferences,
    localState.feeds,
    localState.savedArticles,
    localState.telegramChannels,
    localState.amazonProducts,
    pushChangesNow,
  ]);

  const signInWithGoogle = useCallback(async () => {
    setErrorMessage(null);
    setStatus('connecting');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorMessage(formatUserError(err));
      setStatus(auth.currentUser ? 'error' : 'signed_out');
    }
  }, []);

  const signOutCloud = useCallback(async () => {
    readyToPushRef.current = false;
    setErrorMessage(null);
    try {
      await signOut(auth);
      setStatus('signed_out');
      setLastSyncedAt(null);
    } catch (err) {
      setErrorMessage(formatUserError(err));
    }
  }, []);

  const syncNow = useCallback(async () => {
    if (!uid) return;
    await pushChangesNow(uid);
  }, [uid, pushChangesNow]);

  return {
    authReady,
    user,
    status,
    errorMessage,
    lastSyncedAt,
    autoSyncEnabled,
    setAutoSyncEnabled,
    signInWithGoogle,
    signOutCloud,
    syncNow,
  };
}
