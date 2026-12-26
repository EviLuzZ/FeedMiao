import { onAuthStateChanged, type User } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, YOUTUBE_SCOPES } from './firebase';
import { isSafeHttpUrl, type FeedSource } from '../types/feed';

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

interface GoogleIdentityWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (config: {
          client_id: string;
          scope: string;
          callback: (response: GisTokenResponse) => void;
          error_callback?: (error: { type?: string; message?: string }) => void;
        }) => GisTokenClient;
        revoke?: (accessToken: string, done?: () => void) => void;
      };
    };
  };
}

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
let gisLoadPromise: Promise<void> | null = null;

// Access token is kept STRICTLY in memory (never localStorage/sessionStorage),
// bound to the active Firebase Auth UID and expiration timestamp.
let cachedYouTubeAccessToken: string | null = null;
let cachedYouTubeOwnerUid: string | null = null;
let cachedYouTubeExpiresAtMs = 0;
let cachedYouTubeUserEmail: string | null = null;

export interface YouTubeChannelProfile {
  id: string;
  title: string;
  avatarUrl: string;
}

export interface YouTubeSubscription {
  channelId: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  publishedAt: string;
}

export interface YouTubeVideoItem {
  videoId: string;
  channelId: string;
  channelTitle: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  publishedAt: string;
  url: string;
}

export function isYouTubeUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  return /(^|\/\/)(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(rawUrl);
}

export function isYouTubeFeed(feed: Pick<FeedSource, 'url' | 'siteUrl'>): boolean {
  return isYouTubeUrl(feed.url) || isYouTubeUrl(feed.siteUrl);
}

function getCurrentUid(): string | null {
  return auth.currentUser?.uid ?? null;
}

export function getCachedYouTubeToken(): string | null {
  if (!cachedYouTubeAccessToken) return null;
  if (Date.now() >= cachedYouTubeExpiresAtMs) {
    clearCachedYouTubeToken();
    return null;
  }
  if (cachedYouTubeOwnerUid !== getCurrentUid()) {
    clearCachedYouTubeToken();
    return null;
  }
  return cachedYouTubeAccessToken;
}

export function getCachedYouTubeEmail(): string | null {
  return getCachedYouTubeToken() ? cachedYouTubeUserEmail : null;
}

export function clearCachedYouTubeToken(): void {
  cachedYouTubeAccessToken = null;
  cachedYouTubeOwnerUid = null;
  cachedYouTubeExpiresAtMs = 0;
  cachedYouTubeUserEmail = null;
}

export function revokeAndClearYouTubeToken(): void {
  const tokenToRevoke = cachedYouTubeAccessToken;
  clearCachedYouTubeToken();
  if (!tokenToRevoke || typeof window === 'undefined') return;
  try {
    const win = window as GoogleIdentityWindow;
    win.google?.accounts?.oauth2?.revoke?.(tokenToRevoke);
  } catch {
    // Ignore revoke errors on client disconnect
  }
}

export function subscribeYouTubeAuthClear(onCleared: () => void): () => void {
  let prevUid: string | null = getCurrentUid();
  return onAuthStateChanged(auth, (user: User | null) => {
    const nextUid = user?.uid ?? null;
    if (!user || nextUid !== prevUid) {
      clearCachedYouTubeToken();
      onCleared();
    }
    prevUid = nextUid;
  });
}

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Ambiente browser non disponibile per collegare YouTube.'));
  }
  const win = window as GoogleIdentityWindow;
  if (win.google?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve();
  }
  if (gisLoadPromise) {
    return gisLoadPromise;
  }
  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_SRC}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(
            new Error(
              'Impossibile caricare il servizio di autorizzazione Google. Controlla la connessione o usa un canale RSS pubblico.'
            )
          );
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      if (win.google?.accounts?.oauth2?.initTokenClient) {
        resolve();
      } else {
        gisLoadPromise = null;
        reject(
          new Error(
            'Servizio di autorizzazione Google non disponibile in questo browser. Puoi usare i canali RSS YouTube oppure aprire FeedMiao in Chrome.'
          )
        );
      }
    };
    script.onerror = () => {
      gisLoadPromise = null;
      reject(
        new Error(
          'Impossibile caricare il servizio di autorizzazione Google. Controlla la connessione o usa un canale RSS pubblico.'
        )
      );
    };
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

/**
 * Requests a read-only YouTube OAuth access token via Google Identity Services
 * WITHOUT ever calling Firebase signInWithPopup / reauthenticateWithPopup,
 * so the active FeedMiao account session can never be switched or disrupted.
 */
export async function connectYouTubeAccount(): Promise<{
  accessToken: string;
}> {
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId?.trim() || '';
  if (!clientId) {
    throw new Error(
      'Client OAuth Google non configurato per YouTube. Puoi comunque aggiungere canali YouTube pubblici via RSS.'
    );
  }

  await loadGoogleIdentityScript();

  const win = window as GoogleIdentityWindow;
  const oauth2 = win.google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    throw new Error(
      'Autorizzazione Google non supportata in questa WebView. Apri FeedMiao in Chrome oppure aggiungi canali YouTube pubblici via RSS.'
    );
  }

  const ownerUidAtRequest = getCurrentUid();
  const scopeStr = YOUTUBE_SCOPES.join(' ');

  return await new Promise<{ accessToken: string }>((resolve, reject) => {
    let settled = false;
    const finishError = (message: string) => {
      if (settled) return;
      settled = true;
      reject(new Error(message));
    };

    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: scopeStr,
        callback: (response) => {
          if (settled) return;
          if (response.error) {
            if (response.error === 'access_denied') {
              finishError('Permesso di lettura YouTube rifiutato.');
              return;
            }
            finishError(
              response.error_description ||
                'Impossibile ottenere il permesso per leggere YouTube.'
            );
            return;
          }
          const accessToken = response.access_token;
          if (!accessToken) {
            finishError(
              'Impossibile ottenere il permesso per leggere YouTube. Riprova concedendo l’accesso in lettura.'
            );
            return;
          }
          // Discard token if the FeedMiao account changed while the popup was open
          if (getCurrentUid() !== ownerUidAtRequest) {
            finishError(
              'L’account FeedMiao è cambiato durante l’autorizzazione. Riprova.'
            );
            return;
          }
          const ttlSeconds = Math.max(60, Number(response.expires_in) || 3500);
          cachedYouTubeAccessToken = accessToken;
          cachedYouTubeOwnerUid = ownerUidAtRequest;
          cachedYouTubeExpiresAtMs = Date.now() + ttlSeconds * 1000;
          cachedYouTubeUserEmail = null;
          settled = true;
          resolve({ accessToken });
        },
        error_callback: (err) => {
          if (err?.type === 'popup_closed') {
            finishError('Finestra di autorizzazione Google chiusa prima del completamento.');
            return;
          }
          if (err?.type === 'popup_failed_to_open') {
            finishError(
              'Popup Google bloccato dal browser o non supportato in questa WebView. Consenti i popup oppure usa un canale RSS pubblico.'
            );
            return;
          }
          finishError(
            err?.message ||
              'Errore durante l’autorizzazione YouTube. Puoi comunque aggiungere canali YouTube via RSS.'
          );
        },
      });

      tokenClient.requestAccessToken({ prompt: 'select_account' });
    } catch {
      finishError(
        'Impossibile avviare la finestra di autorizzazione Google. Apri FeedMiao in Chrome oppure usa i canali RSS pubblici.'
      );
    }
  });
}

class YouTubeApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function isYouTubeUnauthorizedError(err: unknown): boolean {
  return err instanceof YouTubeApiError && (err.status === 401 || err.status === 403);
}

async function ytFetchJson<T>(url: string, accessToken: string): Promise<T> {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    let detail = '';
    try {
      const errBody = (await res.json()) as { error?: { message?: string } };
      detail = errBody?.error?.message || '';
    } catch {
      // Ignore parse error
    }
    if (res.status === 401) {
      clearCachedYouTubeToken();
      throw new YouTubeApiError(
        'La sessione YouTube è scaduta. Ricollega il tuo account Google.',
        401
      );
    }
    if (res.status === 403) {
      throw new YouTubeApiError(
        detail ||
          'Accesso a YouTube non autorizzato oppure quota giornaliera API raggiunta.',
        403
      );
    }
    throw new YouTubeApiError(
      detail || 'Impossibile caricare i dati da YouTube in questo momento.',
      res.status
    );
  }
  return (await res.json()) as T;
}

export async function fetchMyYouTubeProfile(
  accessToken: string
): Promise<YouTubeChannelProfile | null> {
  const data = await ytFetchJson<{
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        thumbnails?: { default?: { url?: string }; medium?: { url?: string } };
      };
    }>;
  }>(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true',
    accessToken
  );
  const first = data.items?.[0];
  if (!first?.id) return null;
  const rawAvatar =
    first.snippet?.thumbnails?.medium?.url ||
    first.snippet?.thumbnails?.default?.url ||
    '';
  return {
    id: first.id,
    title: first.snippet?.title || 'Il mio canale YouTube',
    avatarUrl: isSafeHttpUrl(rawAvatar) ? rawAvatar : '',
  };
}

export async function fetchMyYouTubeSubscriptions(
  accessToken: string
): Promise<YouTubeSubscription[]> {
  const out: YouTubeSubscription[] = [];
  let pageToken = '';

  // Cap at 2 pages (up to 100 subscriptions) for fast UX and low quota use
  for (let page = 0; page < 2; page += 1) {
    const tokenParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const data = await ytFetchJson<{
      nextPageToken?: string;
      items?: Array<{
        snippet?: {
          title?: string;
          description?: string;
          publishedAt?: string;
          resourceId?: { channelId?: string };
          thumbnails?: { default?: { url?: string }; medium?: { url?: string } };
        };
      }>;
    }>(
      `https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&maxResults=50&order=alphabetical${tokenParam}`,
      accessToken
    );

    for (const item of data.items ?? []) {
      const chId = item.snippet?.resourceId?.channelId;
      if (!chId) continue;
      const rawThumb =
        item.snippet?.thumbnails?.medium?.url ||
        item.snippet?.thumbnails?.default?.url ||
        '';
      out.push({
        channelId: chId,
        title: item.snippet?.title || 'Canale YouTube',
        description: (item.snippet?.description || '').slice(0, 200),
        thumbnailUrl: isSafeHttpUrl(rawThumb) ? rawThumb : '',
        publishedAt: item.snippet?.publishedAt || '',
      });
    }

    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  return out;
}

export async function fetchLatestVideosForChannels(
  accessToken: string,
  channelIds: readonly string[],
  maxChannels = 12,
  videosPerChannel = 4
): Promise<YouTubeVideoItem[]> {
  const targets = channelIds.slice(0, maxChannels);
  if (targets.length === 0) return [];

  // Single batched call to resolve uploads playlist IDs for all selected channels
  const chData = await ytFetchJson<{
    items?: Array<{
      id?: string;
      contentDetails?: { relatedPlaylists?: { uploads?: string } };
    }>;
  }>(
    `https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${encodeURIComponent(
      targets.join(',')
    )}`,
    accessToken
  );

  const uploadsIds: string[] = [];
  for (const item of chData.items ?? []) {
    const plId = item.contentDetails?.relatedPlaylists?.uploads;
    if (plId) uploadsIds.push(plId);
  }

  const allVideos: YouTubeVideoItem[] = [];
  const seen = new Set<string>();

  await Promise.allSettled(
    uploadsIds.map(async (playlistId) => {
      const plData = await ytFetchJson<{
        items?: Array<{
          snippet?: {
            title?: string;
            description?: string;
            publishedAt?: string;
            channelId?: string;
            channelTitle?: string;
            resourceId?: { videoId?: string };
            thumbnails?: {
              high?: { url?: string };
              medium?: { url?: string };
              default?: { url?: string };
            };
          };
        }>;
      }>(
        `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${encodeURIComponent(
          playlistId
        )}&maxResults=${videosPerChannel}`,
        accessToken
      );

      for (const item of plData.items ?? []) {
        const videoId = item.snippet?.resourceId?.videoId;
        if (!videoId || seen.has(videoId)) continue;
        seen.add(videoId);
        const rawThumb =
          item.snippet?.thumbnails?.high?.url ||
          item.snippet?.thumbnails?.medium?.url ||
          item.snippet?.thumbnails?.default?.url ||
          `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
        allVideos.push({
          videoId,
          channelId: item.snippet?.channelId || '',
          channelTitle: item.snippet?.channelTitle || 'YouTube',
          title: item.snippet?.title || 'Video YouTube',
          description: (item.snippet?.description || '').slice(0, 260),
          thumbnailUrl: isSafeHttpUrl(rawThumb) ? rawThumb : '',
          publishedAt: item.snippet?.publishedAt || '',
          url: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
        });
      }
    })
  );

  allVideos.sort((a, b) => {
    const tA = Date.parse(a.publishedAt) || 0;
    const tB = Date.parse(b.publishedAt) || 0;
    return tB - tA;
  });

  return allVideos;
}
