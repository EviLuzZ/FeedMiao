import {collectionIndicator,collectionMatches,type CloudCollectionIndicators} from '../lib/cloudSyncIndicators';
import {decodeCloudFeedTags} from '../lib/cloudPreferenceExtras';
import { feedEndpointKey } from '../lib/feedUrl';
import {withLegacyPreferenceFallback,mergeFirstCloudPalettes,hasMigratedCloudPalettes,markCloudPalettesMigrated,encodeCloudPalettes,encodeCloudPreferenceEnvelope} from '../lib/cloudPreferenceExtras';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth';
import type { FeedSource } from '../types/feed';
import type { AmazonProduct } from '../lib/amazon';
import {
  amazonDocId,
  clearAllLocalAppData,
  clearLocalAccountSnapshot,
  clearLocalTombstones,
  createDefaultCloudPreferences,
  createEmptyTombstones,
  deleteAllUserCloudData,
  ensureUserProfileDoc,
  feedDocId,
  fetchAllCloudData,
  hasAnyTombstone,
  loadLocalAccountSnapshot,
  loadLocalTombstones,
  mergeTombstones,
  savedDocId,
  saveLocalAccountSnapshot,
  saveLocalTombstones,
  serializeAmazonProduct,
  serializeFeed,
  serializePreferences,
  serializeSavedArticle,
  serializeTelegramChannel,
  serializeTombstones,
  subscribeCloudSync,
  syncCollectionDiff,
  telegramDocId,
  writePreferencesToCloud,
  writeTombstonesToCloud,
  type CloudPreferencesPayload,
  type CloudSnapshotData,
  type CloudTombstones,
  type SyncCollectionName,
} from '../lib/cloudSync';
import { auth } from '../lib/firebase';
import {useAccountDevices} from './useAccountDevices';
import { signInGoogleAccount, reauthenticateGoogleAccount } from '../lib/googleSignIn';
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
  applyPreferences: (prefs: CloudPreferencesPayload,replaceReading?:boolean) => void;
  applyFeeds: (feeds: FeedSource[]) => void;
  applySavedArticles: (items: SavedArticle[]) => void;
  applyTelegramChannels: (channels: TelegramChannel[]) => void;
  applyAmazonProducts: (products: AmazonProduct[]) => void;
}

const DEBOUNCE_MS = 1300;
const LS_CLOUD_ENABLED_KEY = 'feedmiao_cloud_sync_enabled_v1';
// New Firebase project: previous cloud UID is not an account switch here. Keep prior marker and local data intact.
const LS_LAST_SYNCED_UID_KEY = 'feedmiao_last_synced_uid_myfeedmiao_v1';

function readLastSyncedUid(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const v = window.localStorage.getItem(LS_LAST_SYNCED_UID_KEY);
    return v && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

function writeLastSyncedUid(uid: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (uid) {
      window.localStorage.setItem(LS_LAST_SYNCED_UID_KEY, uid);
    } else {
      window.localStorage.removeItem(LS_LAST_SYNCED_UID_KEY);
    }
  } catch {
    // Ignore storage error
  }
}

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
  maxItems: number,
  options?: {
    getDocId: (item: T) => string;
    tombstones: Record<string, number>;
    getItemTimeMs?: (item: T) => number;
  }
): T[] {
  const map = new Map<string, T>();
  for (const item of localList) {
    if (options) {
      const deletedAt = options.tombstones[options.getDocId(item)] ?? 0;
      if (deletedAt > 0) {
        const itemMs = options.getItemTimeMs ? options.getItemTimeMs(item) : 0;
        // Drop local item if it was deleted after (or without a newer timestamp than) its creation/save time
        if (itemMs === 0 || deletedAt >= itemMs) {
          continue;
        }
      }
    }
    map.set(getKey(item), item);
  }
  // Cloud items win on conflict during initial connect
  for (const item of cloudList) {
    if (options) {
      const deletedAt = options.tombstones[options.getDocId(item)] ?? 0;
      if (deletedAt > 0) {
        const itemMs = options.getItemTimeMs ? options.getItemTimeMs(item) : 0;
        if (itemMs > 0 && deletedAt >= itemMs) {
          continue;
        }
      }
    }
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
  includeLocalOnly: boolean,
  tombstones?: Record<string, number>
): AmazonProduct[] {
  const map = new Map<string, AmazonProduct>();
  const localById = new Map(localList.map((p) => [p.id, p]));
  if (includeLocalOnly) {
    for (const lp of localList) {
      const deletedAt = tombstones ? (tombstones[amazonDocId(lp.id)] ?? 0) : 0;
      if (deletedAt > 0) {
        const addedMs = lp.addedAt ? Date.parse(lp.addedAt) || 0 : 0;
        if (addedMs === 0 || deletedAt >= addedMs) {
          continue;
        }
      }
      map.set(lp.id, lp);
    }
  }
  for (const rp of remoteList) {
    const deletedAt = tombstones ? (tombstones[amazonDocId(rp.id)] ?? 0) : 0;
    if (deletedAt > 0) {
      const addedMs = rp.addedAt ? Date.parse(rp.addedAt) || 0 : 0;
      if (addedMs > 0 && deletedAt >= addedMs) {
        continue;
      }
    }
    const lp = localById.get(rp.id);
    map.set(rp.id, lp ? mergeAmazonProductPair(rp, lp) : rp);
  }
  return Array.from(map.values()).slice(0, 40);
}

function getLocalDocIds(state: CloudSyncLocalState): Record<SyncCollectionName, Set<string>> {
  return {
    feeds: new Set(state.feeds.map((f) => feedDocId(f))),
    saved: new Set(state.savedArticles.map((a) => savedDocId(a.articleKey))),
    telegram: new Set(state.telegramChannels.map((c) => telegramDocId(c))),
    amazon: new Set(state.amazonProducts.map((p) => amazonDocId(p.id))),
  };
}

function tagSignature(serialized:string):string {
  try {
    const data=JSON.parse(serialized);
    return JSON.stringify([data.notifTags??[],data.notifTelegramGlobalTags??[],decodeCloudFeedTags(data.personalPalettesJson)??[]]);
  } catch {return '';}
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
  const [manualUid,setManualUid]=useState<string|null>(null);
  const [status, setStatus] = useState<CloudSyncStatus>('signed_out');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const accountDevices=useAccountDevices(user,emailVerified,lastSyncedAt);

  const localStateRef = useRef(localState);
  localStateRef.current = localState;
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const indicatorSnapshotRef=useRef<{uid:string;feeds:Map<string,string>;saved:Map<string,string>;telegram:Map<string,string>;amazon:Map<string,string>;tags:string}|null>(null);
  const readyToPushRef = useRef(false);
  const activeUidRef = useRef<string | null>(null);
  const prefsExistRemoteRef = useRef(false);
  const tombstonesExistRemoteRef = useRef(false);
  const tombstonesRef = useRef<CloudTombstones>(loadLocalTombstones(readLastSyncedUid()));
  const lastTombstonesSigRef = useRef('');
  const lastPrefsSigRef = useRef('');
  const rejectedExtrasSigRef = useRef('');
  const lastFeedSigsRef = useRef<Map<string, string>>(new Map());
  const lastSavedSigsRef = useRef<Map<string, string>>(new Map());
  const lastTelegramSigsRef = useRef<Map<string, string>>(new Map());
  const lastAmazonSigsRef = useRef<Map<string, string>>(new Map());
  const prevLocalDocIdsRef = useRef<Record<SyncCollectionName, Set<string>>>(
    getLocalDocIds(localState)
  );
  const prevLocalDocIdsUidRef = useRef<string | null>(readLastSyncedUid());
  const suppressLocalTombstoneDiffRef = useRef(false);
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
    if (code === 'auth/native-unavailable') return 'Accesso Google non disponibile. Riprova oppure usa email e password.';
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
      if (prefsSerialized !== lastPrefsSigRef.current && prefsSerialized !== rejectedExtrasSigRef.current) {
        const extrasSynced = await writePreferencesToCloud(uid, current.preferences, prefsExistRemoteRef.current);
        if (extrasSynced && current.preferences.personalPalettes) markCloudPalettesMigrated(uid);
        const extrasWarning='Alcune preferenze o letture meno recenti restano in locale: limite di spazio o regole cloud. Conserva anche un backup JSON.';
        if (!extrasSynced) setInfoMessage(extrasWarning);
        else setInfoMessage(previous=>previous===extrasWarning?null:previous);
        prefsExistRemoteRef.current = true;
        rejectedExtrasSigRef.current = extrasSynced ? '' : prefsSerialized;
        lastPrefsSigRef.current = extrasSynced ? prefsSerialized : JSON.stringify(serializePreferences(uid,current.preferences,false));
      }

      const feedMap = buildFeedMap(uid, current.feeds);
      const feedResult = await syncCollectionDiff(
        uid,
        'feeds',
        feedMap,
        lastFeedSigsRef.current
      );
      lastFeedSigsRef.current = feedResult.nextSigs;

      const savedMap = buildSavedMap(uid, current.savedArticles);
      const savedResult = await syncCollectionDiff(
        uid,
        'saved',
        savedMap,
        lastSavedSigsRef.current
      );
      lastSavedSigsRef.current = savedResult.nextSigs;

      const tgMap = buildTelegramMap(uid, current.telegramChannels);
      const tgResult = await syncCollectionDiff(
        uid,
        'telegram',
        tgMap,
        lastTelegramSigsRef.current
      );
      lastTelegramSigsRef.current = tgResult.nextSigs;

      const amzMap = buildAmazonMap(uid, current.amazonProducts);
      const amzResult = await syncCollectionDiff(
        uid,
        'amazon',
        amzMap,
        lastAmazonSigsRef.current
      );
      lastAmazonSigsRef.current = amzResult.nextSigs;

      // Record deletion tombstones for items removed locally and clear for re-added items
      const nowMs = Date.now();
      let tombstonesChanged = false;
      const nextTombstones: CloudTombstones = {
        feeds: { ...tombstonesRef.current.feeds },
        saved: { ...tombstonesRef.current.saved },
        telegram: { ...tombstonesRef.current.telegram },
        amazon: { ...tombstonesRef.current.amazon },
      };
      const recordDeleted = (col: SyncCollectionName, ids: string[]) => {
        for (const id of ids) {
          nextTombstones[col][id] = nowMs;
          tombstonesChanged = true;
        }
      };
      recordDeleted('feeds', feedResult.deletedDocIds);
      recordDeleted('saved', savedResult.deletedDocIds);
      recordDeleted('telegram', tgResult.deletedDocIds);
      recordDeleted('amazon', amzResult.deletedDocIds);

      // Clear tombstones for items explicitly present now (re-added by user)
      const clearPresent = (col: SyncCollectionName, presentKeys: Iterable<string>) => {
        for (const key of presentKeys) {
          if (Object.prototype.hasOwnProperty.call(nextTombstones[col], key)) {
            delete nextTombstones[col][key];
            tombstonesChanged = true;
          }
        }
      };
      clearPresent('feeds', feedMap.keys());
      clearPresent('saved', savedMap.keys());
      clearPresent('telegram', tgMap.keys());
      clearPresent('amazon', amzMap.keys());

      if (tombstonesChanged) {
        tombstonesRef.current = mergeTombstones(createEmptyTombstones(), nextTombstones, nowMs);
        saveLocalTombstones(tombstonesRef.current, uid);
      }

      const tombstonesSerialized = JSON.stringify(
        serializeTombstones(uid, tombstonesRef.current, nowMs)
      );
      const shouldWriteTombstones =
        (tombstonesExistRemoteRef.current || hasAnyTombstone(tombstonesRef.current)) &&
        tombstonesSerialized !== lastTombstonesSigRef.current;
      if (shouldWriteTombstones) {
        await writeTombstonesToCloud(uid, tombstonesRef.current, tombstonesExistRemoteRef.current);
        tombstonesExistRemoteRef.current = true;
        lastTombstonesSigRef.current = tombstonesSerialized;
      }

      if(activeUidRef.current===uid&&auth.currentUser?.uid===uid){
        indicatorSnapshotRef.current={uid,feeds:feedResult.nextSigs,saved:savedResult.nextSigs,telegram:tgResult.nextSigs,amazon:amzResult.nextSigs,tags:tagSignature(lastPrefsSigRef.current)};
      }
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
      const nextUid = nextUser?.uid ?? null;
      const prevUid = activeUidRef.current;
      const verified = nextUser?.emailVerified === true;

      if (prevUid !== nextUid) {
        indicatorSnapshotRef.current=null;
        readyToPushRef.current = false;
        prefsExistRemoteRef.current = false;
        tombstonesExistRemoteRef.current = false;
        lastPrefsSigRef.current = '';
        lastTombstonesSigRef.current = '';
        lastFeedSigsRef.current = new Map();
        lastSavedSigsRef.current = new Map();
        lastTelegramSigsRef.current = new Map();
        lastAmazonSigsRef.current = new Map();
        activeUidRef.current = nextUid;
        tombstonesRef.current = nextUid
          ? loadLocalTombstones(nextUid)
          : createEmptyTombstones();
      }

      setUser(nextUser);
      setEmailVerified(verified);
      setAuthReady(true);
      if (!nextUser) {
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
    if (!authReady || !uid || !user || !emailVerified || (!autoSyncEnabled&&manualUid!==uid)) {
      readyToPushRef.current = false;
      if (authReady && uid && !emailVerified) {
        setStatus('unverified_email');
      } else if(authReady&&uid&&!autoSyncEnabled){setStatus(prev=>prev==='connecting'||prev==='syncing'?'synced':prev);}
      return;
    }

    let cancelled = false;
    let unsubSnapshots: (() => void) | null = null;
    readyToPushRef.current = false;
    rejectedExtrasSigRef.current = '';
    setStatus('connecting');
    setErrorMessage(null);

    const bootstrap = async () => {
      try {
        await ensureUserProfileDoc(user);
        if (cancelled) return;

        const remote: CloudSnapshotData = await fetchAllCloudData(uid);
        if (cancelled) return;

        const local = localStateRef.current;
        const lastSyncedUid = readLastSyncedUid();
        const isAccountSwitch = Boolean(lastSyncedUid && lastSyncedUid !== uid);
        const isFirstCloudLoginFromGuest = !lastSyncedUid;

        // Preserve previous account's unsynced/offline local state before switching to another UID
        let restoredTargetSnapshot = null as ReturnType<typeof loadLocalAccountSnapshot>;
        if (isAccountSwitch && lastSyncedUid) {
          const previousSnapshotSaved = saveLocalAccountSnapshot(lastSyncedUid, {
            preferences: local.preferences,
            feeds: local.feeds,
            savedArticles: local.savedArticles,
            telegramChannels: local.telegramChannels,
            amazonProducts: local.amazonProducts,
          });
          if (!previousSnapshotSaved) {
            // Abort switch before overwriting any local data, tombstones, or cloud state
            activeUidRef.current = lastSyncedUid;
            tombstonesRef.current = loadLocalTombstones(lastSyncedUid);
            readyToPushRef.current = false;
            setErrorMessage(
              'Cambio account interrotto: spazio locale insufficiente per mettere al sicuro i dati del profilo precedente. Nessun dato locale è stato sovrascritto: libera spazio o ricollegati al vecchio account per sincronizzare prima.'
            );
            setStatus('error');
            return;
          }
          restoredTargetSnapshot = loadLocalAccountSnapshot(uid);
        }

        // Strictly isolate local data and tombstones when switching accounts
        const scopedLocalTombstones = isAccountSwitch
          ? loadLocalTombstones(uid)
          : isFirstCloudLoginFromGuest
            ? mergeTombstones(loadLocalTombstones(uid), loadLocalTombstones(null))
            : loadLocalTombstones(uid);

        const localFeedsForMerge = isAccountSwitch
          ? (restoredTargetSnapshot?.feeds ?? [])
          : local.feeds;
        const localSavedForMerge = isAccountSwitch
          ? (restoredTargetSnapshot?.savedArticles ?? [])
          : local.savedArticles;
        const localTelegramForMerge = isAccountSwitch
          ? (restoredTargetSnapshot?.telegramChannels ?? [])
          : local.telegramChannels;
        const localAmazonForMerge = isAccountSwitch
          ? (restoredTargetSnapshot?.amazonProducts ?? [])
          : local.amazonProducts;
        // On account switch, never inherit the previous account's preferences
        const localPreferencesForFallback = isAccountSwitch
          ? ({...createDefaultCloudPreferences(), ...restoredTargetSnapshot?.preferences})
          : local.preferences;

        // Merge remote and this user's own deletion tombstones before merging collections
        tombstonesExistRemoteRef.current = remote.tombstones !== null;
        const mergedTombstones = mergeTombstones(
          scopedLocalTombstones,
          remote.tombstones ?? createEmptyTombstones()
        );
        tombstonesRef.current = mergedTombstones;
        saveLocalTombstones(mergedTombstones, uid);
        if (isFirstCloudLoginFromGuest) {
          clearLocalTombstones(null);
        }
        if (remote.tombstones) {
          lastTombstonesSigRef.current = JSON.stringify(
            serializeTombstones(uid, remote.tombstones)
          );
        } else {
          lastTombstonesSigRef.current = '';
        }

        const initialPreferences = remote.preferences
          ? withLegacyPreferenceFallback(remote.preferences, localPreferencesForFallback)
          : localPreferencesForFallback;
        if(remote.preferences?.personalPalettes && localPreferencesForFallback.personalPalettes &&
          (!hasMigratedCloudPalettes(uid)||encodeCloudPreferenceEnvelope(localPreferencesForFallback)===undefined)) {
          initialPreferences.personalPalettes=mergeFirstCloudPalettes(remote.preferences.personalPalettes,localPreferencesForFallback.personalPalettes);
          if(JSON.stringify(initialPreferences.personalPalettes)===JSON.stringify(remote.preferences.personalPalettes))
            markCloudPalettesMigrated(uid);
        }

        // Record remote baseline signatures so initial push only sends local-only differences
        prefsExistRemoteRef.current = remote.preferences !== null;
        if (remote.preferences) {
          lastPrefsSigRef.current = JSON.stringify(serializePreferences(uid, remote.preferences));
          handlersRef.current.applyPreferences(initialPreferences,isAccountSwitch);
        } else if (isAccountSwitch) {
          lastPrefsSigRef.current = '';
          handlersRef.current.applyPreferences(localPreferencesForFallback,true);
        }

        const remoteFeedMap = buildFeedMap(uid, remote.feeds);
        lastFeedSigsRef.current = new Map(
          Array.from(remoteFeedMap.entries()).map(([k, v]) => [k, v.sig])
        );
        const mergedFeeds = mergeByKey(
          remote.feeds,
          localFeedsForMerge,
          (f) => feedEndpointKey(f.url),
          100,
          {
            getDocId: feedDocId,
            tombstones: mergedTombstones.feeds,
            getItemTimeMs: (f) => (f.addedAt ? Date.parse(f.addedAt) || 0 : 0),
          }
        );
        if (
          isAccountSwitch ||
          remote.feeds.length > 0 ||
          mergedFeeds.length !== local.feeds.length
        ) {
          suppressLocalTombstoneDiffRef.current = true;
          handlersRef.current.applyFeeds(mergedFeeds);
        }

        const remoteSavedMap = buildSavedMap(uid, remote.savedArticles);
        lastSavedSigsRef.current = new Map(
          Array.from(remoteSavedMap.entries()).map(([k, v]) => [k, v.sig])
        );
        const mergedSaved = mergeByKey(
          remote.savedArticles,
          localSavedForMerge,
          (a) => a.articleKey,
          200,
          {
            getDocId: (a) => savedDocId(a.articleKey),
            tombstones: mergedTombstones.saved,
            getItemTimeMs: (a) => Date.parse(a.savedAt) || 0,
          }
        );
        mergedSaved.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
        if (
          isAccountSwitch ||
          remote.savedArticles.length > 0 ||
          mergedSaved.length !== local.savedArticles.length
        ) {
          suppressLocalTombstoneDiffRef.current = true;
          handlersRef.current.applySavedArticles(mergedSaved);
        }

        const remoteTgMap = buildTelegramMap(uid, remote.telegramChannels);
        lastTelegramSigsRef.current = new Map(
          Array.from(remoteTgMap.entries()).map(([k, v]) => [k, v.sig])
        );
        const mergedTg = mergeByKey(
          remote.telegramChannels,
          localTelegramForMerge,
          (c) => c.id,
          25,
          {
            getDocId: telegramDocId,
            tombstones: mergedTombstones.telegram,
            getItemTimeMs: (c) => Date.parse(c.addedAt) || 0,
          }
        );
        if (
          isAccountSwitch ||
          remote.telegramChannels.length > 0 ||
          mergedTg.length !== local.telegramChannels.length
        ) {
          suppressLocalTombstoneDiffRef.current = true;
          handlersRef.current.applyTelegramChannels(mergedTg);
        }

        const remoteAmzMap = buildAmazonMap(uid, remote.amazonProducts);
        lastAmazonSigsRef.current = new Map(
          Array.from(remoteAmzMap.entries()).map(([k, v]) => [k, v.sig])
        );
        const mergedAmz = mergeAmazonLists(
          remote.amazonProducts,
          localAmazonForMerge,
          !isAccountSwitch || Boolean(restoredTargetSnapshot),
          mergedTombstones.amazon
        );
        if (
          isAccountSwitch ||
          remote.amazonProducts.length > 0 ||
          mergedAmz.length !== local.amazonProducts.length
        ) {
          suppressLocalTombstoneDiffRef.current = true;
          handlersRef.current.applyAmazonProducts(mergedAmz);
        }

        writeLastSyncedUid(uid);
        if (isAccountSwitch) {
          if (restoredTargetSnapshot) {
            setInfoMessage(
              'Account cambiato: i dati locali del profilo precedente sono stati salvati e sono stati ripristinati i tuoi dati precedenti di questo account.'
            );
          } else {
            setInfoMessage(
              'Account cambiato: i dati locali del profilo precedente sono stati salvati al sicuro sul dispositivo; caricati solo i dati di questo profilo.'
            );
          }
        }

        // Push any local-only items / initial preferences / tombstones to Firestore
        localStateRef.current = {
          preferences: initialPreferences,
          feeds: mergedFeeds,
          savedArticles: mergedSaved,
          telegramChannels: mergedTg,
          amazonProducts: mergedAmz,
        };
        prevLocalDocIdsRef.current = getLocalDocIds(localStateRef.current);
        prevLocalDocIdsUidRef.current = uid;
        await pushChangesNow(uid);
        if (cancelled) return;
        if (restoredTargetSnapshot) {
          clearLocalAccountSnapshot(uid);
        }

        if(!autoSyncEnabled)return;
        readyToPushRef.current = true;

        // Subscribe to real-time updates from other devices (never writes back inside onSnapshot)
        unsubSnapshots = subscribeCloudSync(uid, {
          onPreferences: (prefs) => {
            if (!prefs) return;
            const sig = JSON.stringify(serializePreferences(uid, prefs));
            prefsExistRemoteRef.current = true;
            if (sig === lastPrefsSigRef.current) return;
            lastPrefsSigRef.current = sig;
            const localPalettes=localStateRef.current.preferences.personalPalettes;
            // Do not replace a larger local collection with an older cloud copy
            // while cloud size limits prevent uploading it.
            handlersRef.current.applyPreferences(localPalettes && (encodeCloudPalettes(localPalettes)===undefined||encodeCloudPreferenceEnvelope(localStateRef.current.preferences)===undefined)
              ? {...prefs,personalPalettes:undefined} : prefs);
            setLastSyncedAt(new Date().toISOString());
          },
          onTombstones: (incomingTombstones) => {
            if (!incomingTombstones) {
              tombstonesExistRemoteRef.current = false;
              lastTombstonesSigRef.current = '';
              return;
            }
            tombstonesExistRemoteRef.current = true;
            const remoteSig = JSON.stringify(serializeTombstones(uid, incomingTombstones));
            if (remoteSig === lastTombstonesSigRef.current) return;
            lastTombstonesSigRef.current = remoteSig;
            const merged = mergeTombstones(tombstonesRef.current, incomingTombstones);
            tombstonesRef.current = merged;
            saveLocalTombstones(merged, uid);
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
            suppressLocalTombstoneDiffRef.current = true;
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
            suppressLocalTombstoneDiffRef.current = true;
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
            suppressLocalTombstoneDiffRef.current = true;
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
              false,
              tombstonesRef.current.amazon
            );
            lastAmazonSigsRef.current = new Map(
              Array.from(nextMap.entries()).map(([k, v]) => [k, v.sig])
            );
            suppressLocalTombstoneDiffRef.current = true;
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
      } finally {if(!cancelled&&manualUid===uid)setManualUid(null);}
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
  }, [authReady, uid, user, emailVerified, autoSyncEnabled, manualUid, pushChangesNow]);

  // Track local deletions/re-adds (strictly scoped to the owning account UID)
  useEffect(() => {
    const targetUid = activeUidRef.current ?? readLastSyncedUid();
    const prevIds = prevLocalDocIdsRef.current;
    const prevOwnerUid = prevLocalDocIdsUidRef.current;
    const nextIds = getLocalDocIds(localState);
    prevLocalDocIdsRef.current = nextIds;
    prevLocalDocIdsUidRef.current = targetUid;

    if (suppressLocalTombstoneDiffRef.current) {
      suppressLocalTombstoneDiffRef.current = false;
      return;
    }

    // Never compute deletion diffs across two different account UIDs
    if (prevOwnerUid !== targetUid) {
      return;
    }

    const nowMs = Date.now();
    let changed = false;
    const nextTombstones: CloudTombstones = {
      feeds: { ...tombstonesRef.current.feeds },
      saved: { ...tombstonesRef.current.saved },
      telegram: { ...tombstonesRef.current.telegram },
      amazon: { ...tombstonesRef.current.amazon },
    };

    const collections: SyncCollectionName[] = ['feeds', 'saved', 'telegram', 'amazon'];
    for (const col of collections) {
      for (const oldId of prevIds[col]) {
        if (!nextIds[col].has(oldId)) {
          nextTombstones[col][oldId] = nowMs;
          changed = true;
        }
      }
      for (const curId of nextIds[col]) {
        if (!prevIds[col].has(curId) && Object.prototype.hasOwnProperty.call(nextTombstones[col], curId)) {
          delete nextTombstones[col][curId];
          changed = true;
        }
      }
    }

    if (changed) {
      tombstonesRef.current = mergeTombstones(createEmptyTombstones(), nextTombstones, nowMs);
      saveLocalTombstones(tombstonesRef.current, targetUid);
    }
  }, [
    localState.feeds,
    localState.savedArticles,
    localState.telegramChannels,
    localState.amazonProducts,
  ]);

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
      await signInGoogleAccount();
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
    const currentUid=auth.currentUser?.uid;
    if(currentUid&&!saveLocalAccountSnapshot(currentUid,localStateRef.current)){
      setErrorMessage('Spazio locale insufficiente: impossibile proteggere i dati prima della disconnessione.');return;
    }
    readyToPushRef.current = false;
    setErrorMessage(null);
    setInfoMessage(null);
    try {
      if(accountDevices.id&&accountDevices.status==='ready'&&navigator.onLine){await Promise.race([accountDevices.dissociate(accountDevices.id),new Promise(resolve=>setTimeout(resolve,2000))]);}
      if(auth.currentUser?.uid===currentUid)await signOut(auth);
      setEmailVerified(false);
      setStatus('signed_out');
      setLastSyncedAt(null);
    } catch (err) {
      setErrorMessage(formatUserError(err));
    }
  }, [accountDevices.id,accountDevices.status,accountDevices.dissociate]);

  const syncNow = useCallback(async () => {
    if (!uid || !emailVerified) return;
    if(!autoSyncEnabled){setManualUid(uid);return;}
    if(!readyToPushRef.current)return;
    rejectedExtrasSigRef.current = '';
    await pushChangesNow(uid);
  }, [uid, emailVerified, autoSyncEnabled, pushChangesNow]);

  const deleteAccount = useCallback(
    async (options?: { password?: string }): Promise<boolean> => {
      const current = auth.currentUser;
      if (!current) {
        setErrorMessage('Nessun account collegato da eliminare.');
        return false;
      }

      setErrorMessage(null);
      setInfoMessage(null);
      setStatus('syncing');

      const providerIds = current.providerData.map((p) => p.providerId);
      const hasPassword = providerIds.includes('password');
      const hasGoogle = providerIds.includes('google.com');
      const trimmedPassword = options?.password ?? '';

      try {
        // Step 1: mandatory re-authentication before destructive deletion
        if (hasPassword && trimmedPassword && current.email) {
          const cred = EmailAuthProvider.credential(current.email, trimmedPassword);
          await reauthenticateWithCredential(current, cred);
        } else if (hasGoogle) {
          await reauthenticateGoogleAccount(current);
        } else if (hasPassword) {
          setErrorMessage('Inserisci la tua password attuale per confermare l’eliminazione.');
          setStatus(current.emailVerified ? 'synced' : 'unverified_email');
          return false;
        } else {
          setErrorMessage('Riaccedi al tuo account prima di procedere con l’eliminazione.');
          setStatus(current.emailVerified ? 'synced' : 'unverified_email');
          return false;
        }

        // Stop any pending background sync before wiping data
        readyToPushRef.current = false;
        if (pushTimerRef.current !== null) {
          window.clearTimeout(pushTimerRef.current);
          pushTimerRef.current = null;
        }

        // Step 2: delete all Firestore user data (while still authenticated & verified)
        if (current.emailVerified) {
          await deleteAllUserCloudData(current.uid);
        }

        // Step 3: delete the Firebase Auth user itself
        await deleteUser(current);

        // Step 4: wipe all localStorage & Android native widget/background prefs
        activeUidRef.current = null;
        tombstonesRef.current = createEmptyTombstones();
        lastFeedSigsRef.current = new Map();
        lastSavedSigsRef.current = new Map();
        lastTelegramSigsRef.current = new Map();
        lastAmazonSigsRef.current = new Map();
        lastPrefsSigRef.current = '';
        lastTombstonesSigRef.current = '';
        clearAllLocalAppData();

        setEmailVerified(false);
        setLastSyncedAt(null);
        setStatus('signed_out');
        setInfoMessage('Account e dati eliminati definitivamente.');

        // Reload immediately so stale in-memory React state cannot write back to localStorage
        if (typeof window !== 'undefined') {
          window.location.reload();
        }
        return true;
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err && typeof err.code === 'string'
            ? err.code
            : '';
        if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
          setErrorMessage('Password non corretta. Riprova per eliminare l’account.');
        } else if (
          code === 'auth/popup-closed-by-user' ||
          code === 'auth/cancelled-popup-request'
        ) {
          setErrorMessage('Conferma identità annullata. L’account non è stato eliminato.');
        } else if (code === 'auth/requires-recent-login') {
          setErrorMessage(
            'Per sicurezza devi accedere di nuovo prima di eliminare l’account.'
          );
        } else if (
          code === 'auth/popup-blocked' ||
          code === 'auth/web-storage-unsupported' ||
          code === 'auth/operation-not-supported-in-this-environment'
        ) {
          setErrorMessage(
            'La conferma Google è bloccata nella WebView Android: completa l’eliminazione dalla pagina web nel browser.'
          );
        } else {
          setErrorMessage(formatUserError(err));
        }
        setStatus(current.emailVerified ? 'error' : 'unverified_email');
        return false;
      }
    },
    []
  );

  // Compute only when the account UI asks for these indicators; no extra network calls.
  const getCollectionIndicators=():CloudCollectionIndicators=>{
    const snapshot=indicatorSnapshotRef.current;
    const confirmed=!!uid&&!!snapshot&&snapshot.uid===uid&&emailVerified;
    const indicator=(matches:boolean)=>collectionIndicator(status,confirmed,matches,autoSyncEnabled);
    if(!confirmed||!snapshot||!uid){const value=indicator(false);return {feeds:value,saved:value,telegram:value,amazon:value,tags:value};}
    const current=localState;
    const prefs=current.preferences;
    const serialized=serializePreferences(uid,prefs);
    const tagsComplete=serialized.notifTags.length===(prefs.notificationSettings.tags??[]).length &&
      serialized.notifTelegramGlobalTags.length===(prefs.notificationSettings.telegramGlobalTags??[]).length &&
      (decodeCloudFeedTags(serialized.personalPalettesJson)??[]).length===(prefs.feedTags??[]).length;
    return {
      feeds:indicator(collectionMatches(buildFeedMap(uid,current.feeds),snapshot.feeds,current.feeds.length)),
      saved:indicator(collectionMatches(buildSavedMap(uid,current.savedArticles),snapshot.saved,current.savedArticles.length)),
      telegram:indicator(collectionMatches(buildTelegramMap(uid,current.telegramChannels),snapshot.telegram,current.telegramChannels.length)),
      amazon:indicator(collectionMatches(buildAmazonMap(uid,current.amazonProducts),snapshot.amazon,current.amazonProducts.length)),
      tags:indicator(tagsComplete&&!!snapshot.tags&&tagSignature(JSON.stringify(serialized))===snapshot.tags),
    };
  };

  return {
    getCollectionIndicators,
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
    accountDevices,
    syncNow,
    deleteAccount,
  };
}
