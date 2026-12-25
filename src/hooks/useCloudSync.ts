import { useCallback, useEffect, useRef, useState } from 'react';
import {
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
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

export type CloudSyncStatus =
  | 'signed_out'
  | 'unverified_email'
  | 'connecting'
  | 'syncing'
  | 'synced'
  | 'error';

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

function mergeAmazonHistory(
  a: AmazonProduct['priceHistory'],
  b: AmazonProduct['priceHistory']
): AmazonProduct['priceHistory'] {
  const combined = [...a, ...b].filter(
    (pt) => pt && typeof pt.price === 'number' && Number.isFinite(pt.price) && pt.price > 0
  );
  combined.sort((x, y) => (Date.parse(x.recordedAt) || 0) - (Date.parse(y.recordedAt) || 0));
  const out: AmazonProduct['priceHistory'] = [];
  for (const pt of combined) {
    const prev = out[out.length - 1];
    if (prev) {
      const samePrice = Math.abs(prev.price - pt.price) < 0.005;
      const dt = Math.abs((Date.parse(pt.recordedAt) || 0) - (Date.parse(prev.recordedAt) || 0));
      if (samePrice && dt < 60 * 1000) {
        continue;
      }
    }
    out.push(pt);
  }
  return out.slice(-240);
}

function mergeAmazonProductPair(remote: AmazonProduct, local: AmazonProduct): AmazonProduct {
  const remoteMs = remote.lastCheckedAt ? Date.parse(remote.lastCheckedAt) || 0 : 0;
  const localMs = local.lastCheckedAt ? Date.parse(local.lastCheckedAt) || 0 : 0;
  const localIsNewer = localMs > remoteMs;
  const primary = localIsNewer ? local : remote;
  const secondary = localIsNewer ? remote : local;
  const priceHistory = mergeAmazonHistory(remote.priceHistory, local.priceHistory);
  const latestHistoryPrice =
    priceHistory.length > 0 ? priceHistory[priceHistory.length - 1].price : null;
  return {
    ...primary,
    title: primary.title || secondary.title,
    imageUrl: primary.imageUrl || secondary.imageUrl,
    currentPrice: primary.currentPrice ?? secondary.currentPrice ?? latestHistoryPrice,
    listPrice: primary.listPrice ?? secondary.listPrice,
    hasUnreadDrop: remote.hasUnreadDrop || local.hasUnreadDrop,
    priceHistory,
    lastCheckedAt:
      remoteMs === 0 && localMs === 0
        ? primary.lastCheckedAt
        : new Date(Math.max(remoteMs, localMs)).toISOString(),
  };
}

function mergeAmazonLists(
  remoteList: AmazonProduct[],
  localList: AmazonProduct[],
  includeLocalOnly: boolean
): AmazonProduct[] {
  const map = new Map<string, AmazonProduct>();
  const localById = new Map(localList.map((p) => [p.id, p]));
  if (includeLocalOnly) {
    for (const lp of localList) {
      map.set(lp.id, lp);
    }
  }
  for (const rp of remoteList) {
    const lp = localById.get(rp.id);
    map.set(rp.id, lp ? mergeAmazonProductPair(rp, lp) : rp);
  }
  return Array.from(map.values()).slice(0, 40);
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
  const [emailVerified, setEmailVerified] = useState(false);
  const [autoSyncEnabled, setAutoSyncEnabledState] = useState<boolean>(() =>
    readCloudEnabledPref()
  );
  const [status, setStatus] = useState<CloudSyncStatus>('signed_out');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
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
    const code =
      err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
        ? err.code
        : '';
    const raw = err instanceof Error ? err.message : String(err);

    if (code === 'auth/popup-closed-by-user' || raw.includes('popup-closed-by-user')) {
      return 'Accesso annullato prima del completamento.';
    }
    if (code === 'auth/cancelled-popup-request' || raw.includes('cancelled-popup-request')) {
      return 'Un’altra finestra di accesso è già aperta. Chiudila e riprova.';
    }
    if (code === 'auth/popup-blocked' || raw.includes('popup-blocked')) {
      return 'Il browser ha bloccato la finestra di accesso Google. Consenti i popup e riprova.';
    }
    if (code === 'auth/unauthorized-domain' || raw.includes('unauthorized-domain')) {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      return host
        ? `Dominio non autorizzato in Firebase Authentication (${host}). Aggiungilo in Firebase Console → Authentication → Settings → Authorized domains.`
        : 'Dominio non autorizzato in Firebase Authentication. Aggiungilo in Authorized domains su Firebase Console.';
    }
    if (code === 'auth/invalid-email' || raw.includes('invalid-email')) {
      return 'Inserisci un indirizzo email valido.';
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found' ||
      raw.includes('INVALID_LOGIN_CREDENTIALS')
    ) {
      return 'Email o password non corretti. Se non hai ancora un account, vai su «Crea account».';
    }
    if (code === 'auth/email-already-in-use' || raw.includes('email-already-in-use')) {
      return 'Questa email è già registrata. Passa su «Accedi» oppure usa «Password dimenticata?».';
    }
    if (code === 'auth/weak-password' || raw.includes('weak-password')) {
      return 'Scegli una password di almeno 6 caratteri.';
    }
    if (code === 'auth/too-many-requests' || raw.includes('too-many-requests')) {
      return 'Troppi tentativi ravvicinati. Attendi qualche minuto e riprova.';
    }
    if (code === 'auth/user-disabled' || raw.includes('user-disabled')) {
      return 'Questo account risulta disabilitato in Firebase.';
    }
    if (code === 'auth/operation-not-allowed' || raw.includes('operation-not-allowed')) {
      return 'Questo metodo di accesso non è attivo in Firebase Console → Authentication → Sign-in method.';
    }
    if (
      code === 'auth/web-storage-unsupported' ||
      code === 'auth/bad-request' ||
      raw.includes('web-storage-unsupported') ||
      raw.includes('The requested action is invalid')
    ) {
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      const isLocal = host === 'localhost' || host === '127.0.0.1';
      if (isLocal) {
        return `Dominio "${host}" non autorizzato in Firebase Authentication (e Google blocca i popup nelle WebView Android). Aggiungi "${host}" in Authorized domains su Firebase Console oppure apri FeedMiao direttamente in Chrome dal link web.`;
      }
      return host
        ? `Accesso Google rifiutato da Firebase (${host}). Verifica che il dominio sia in Authorized domains e apri l’app in Chrome senza blocco popup/cookie.`
        : 'Accesso Google bloccato dal browser o dalla WebView. Apri l’app in Chrome/browser principale e riprova.';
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
    return code
      ? `Errore di sincronizzazione cloud (${code}). Riprova tra poco.`
      : 'Si è verificato un errore durante la sincronizzazione cloud.';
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
      const verified = nextUser?.emailVerified === true;
      setUser(nextUser);
      setEmailVerified(verified);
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
        setInfoMessage(null);
      } else if (!verified) {
        readyToPushRef.current = false;
        setStatus('unverified_email');
      }
    });
    return unsub;
  }, []);

  // Initial merge + live onSnapshot listeners (strictly gated on authReady && user && emailVerified && autoSyncEnabled)
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid || !user || !emailVerified || !autoSyncEnabled) {
      readyToPushRef.current = false;
      if (authReady && uid && !emailVerified) {
        setStatus('unverified_email');
      } else if (authReady && uid && !autoSyncEnabled) {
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
        const mergedAmz = mergeAmazonLists(remote.amazonProducts, local.amazonProducts, true);
        if (remote.amazonProducts.length > 0 || local.amazonProducts.length > 0) {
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
            const merged = mergeAmazonLists(
              products,
              localStateRef.current.amazonProducts,
              false
            );
            lastAmazonSigsRef.current = new Map(
              Array.from(nextMap.entries()).map(([k, v]) => [k, v.sig])
            );
            handlersRef.current.applyAmazonProducts(merged);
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
  }, [authReady, uid, user, emailVerified, autoSyncEnabled, pushChangesNow]);

  // Debounced outgoing diff sync when local state changes
  useEffect(() => {
    if (!authReady || !uid || !emailVerified || !autoSyncEnabled || !readyToPushRef.current) {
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
    emailVerified,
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
    setInfoMessage(null);
    setStatus('connecting');
    try {
      await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setStatus(auth.currentUser ? (auth.currentUser.emailVerified ? 'synced' : 'unverified_email') : 'signed_out');
        setInfoMessage('Accesso Google annullato.');
        return;
      }
      console.error('Google Sign-In error:', err);
      setErrorMessage(formatUserError(err));
      setStatus(auth.currentUser ? (auth.currentUser.emailVerified ? 'error' : 'unverified_email') : 'signed_out');
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<boolean> => {
    setErrorMessage(null);
    setInfoMessage(null);
    setStatus('connecting');
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!cred.user.emailVerified) {
        setEmailVerified(false);
        setStatus('unverified_email');
        setInfoMessage('Conferma prima la tua email dal link ricevuto nella casella di posta.');
      }
      return true;
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code
          : '';
      const expected =
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found' ||
        code === 'auth/invalid-email' ||
        code === 'auth/too-many-requests';
      if (!expected) {
        console.error('Email Sign-In error:', err);
      }
      setErrorMessage(formatUserError(err));
      setStatus('signed_out');
      return false;
    }
  }, []);

  const registerWithEmail = useCallback(async (email: string, password: string): Promise<boolean> => {
    setErrorMessage(null);
    setInfoMessage(null);
    setStatus('connecting');
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      setEmailVerified(cred.user.emailVerified);
      try {
        await sendEmailVerification(cred.user);
        setInfoMessage(
          'Account creato! Ti abbiamo inviato un’email con il link di verifica (controlla anche Spam/Promozioni).'
        );
      } catch (verifyErr) {
        console.error('Verification email error:', verifyErr);
        setInfoMessage(
          'Account creato, ma non sono riuscito a inviare subito l’email di verifica. Premi «Reinvia email» tra un attimo.'
        );
      }
      setStatus(cred.user.emailVerified ? 'connecting' : 'unverified_email');
      return true;
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
          ? err.code
          : '';
      const expected =
        code === 'auth/email-already-in-use' ||
        code === 'auth/invalid-email' ||
        code === 'auth/weak-password' ||
        code === 'auth/too-many-requests';
      if (!expected) {
        console.error('Email Sign-Up error:', err);
      }
      setErrorMessage(formatUserError(err));
      setStatus('signed_out');
      return false;
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return;
    setErrorMessage(null);
    setInfoMessage(null);
    setStatus('connecting');
    try {
      await sendEmailVerification(current);
      setInfoMessage('Email di verifica reinviata. Apri il link ricevuto e poi premi «Ho verificato, attiva».');
    } catch (err) {
      console.error('Resend verification error:', err);
      setErrorMessage(formatUserError(err));
    } finally {
      setStatus(current.emailVerified ? 'synced' : 'unverified_email');
    }
  }, []);

  const checkEmailVerified = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) return;
    setErrorMessage(null);
    setInfoMessage(null);
    setStatus('connecting');
    try {
      await current.reload();
      await current.getIdToken(true);
      const refreshed = auth.currentUser;
      const verified = refreshed?.emailVerified === true;
      setUser(refreshed);
      setEmailVerified(verified);
      if (verified) {
        setInfoMessage('Email confermata! Sincronizzazione cloud attivata.');
        setStatus('connecting');
      } else {
        setStatus('unverified_email');
        setInfoMessage('Email non ancora confermata. Apri il link nella tua casella di posta e riprova.');
      }
    } catch (err) {
      console.error('Reload verification error:', err);
      setErrorMessage(formatUserError(err));
      setStatus('unverified_email');
    }
  }, []);

  const sendPasswordReset = useCallback(async (email: string): Promise<boolean> => {
    const trimmed = email.trim();
    if (!trimmed) {
      setErrorMessage('Inserisci prima il tuo indirizzo email nel campo qui sopra.');
      return false;
    }
    setErrorMessage(null);
    setInfoMessage(null);
    setStatus('connecting');
    try {
      await sendPasswordResetEmail(auth, trimmed);
      setInfoMessage(`Ti abbiamo inviato un’email a ${trimmed} per reimpostare la password.`);
      setStatus('signed_out');
      return true;
    } catch (err) {
      console.error('Password reset error:', err);
      setErrorMessage(formatUserError(err));
      setStatus('signed_out');
      return false;
    }
  }, []);

  const signOutCloud = useCallback(async () => {
    readyToPushRef.current = false;
    setErrorMessage(null);
    setInfoMessage(null);
    try {
      await signOut(auth);
      setEmailVerified(false);
      setStatus('signed_out');
      setLastSyncedAt(null);
    } catch (err) {
      setErrorMessage(formatUserError(err));
    }
  }, []);

  const syncNow = useCallback(async () => {
    if (!uid || !emailVerified) return;
    await pushChangesNow(uid);
  }, [uid, emailVerified, pushChangesNow]);

  return {
    authReady,
    user,
    emailVerified,
    status,
    errorMessage,
    infoMessage,
    lastSyncedAt,
    autoSyncEnabled,
    setAutoSyncEnabled,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resendVerificationEmail,
    checkEmailVerified,
    sendPasswordReset,
    signOutCloud,
    syncNow,
  };
}
