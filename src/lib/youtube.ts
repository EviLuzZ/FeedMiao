import {
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import { auth, youtubeGoogleProvider } from './firebase';
import { isSafeHttpUrl, type FeedSource } from '../types/feed';

// Access token is kept STRICTLY in memory (never localStorage/sessionStorage).
let cachedYouTubeAccessToken: string | null = null;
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

export function getCachedYouTubeToken(): string | null {
  return cachedYouTubeAccessToken;
}

export function getCachedYouTubeEmail(): string | null {
  return cachedYouTubeUserEmail;
}

export function clearCachedYouTubeToken(): void {
  cachedYouTubeAccessToken = null;
  cachedYouTubeUserEmail = null;
}

export function subscribeYouTubeAuthClear(onCleared: () => void): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (!user) {
      clearCachedYouTubeToken();
      onCleared();
    }
  });
}

export async function connectYouTubeAccount(): Promise<{
  user: User;
  accessToken: string;
}> {
  const currentUser = auth.currentUser;
  const result = currentUser
    ? await reauthenticateWithPopup(currentUser, youtubeGoogleProvider).catch(() =>
        signInWithPopup(auth, youtubeGoogleProvider)
      )
    : await signInWithPopup(auth, youtubeGoogleProvider);

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error(
      'Impossibile ottenere il permesso per leggere YouTube. Riprova concedendo l’accesso in lettura.'
    );
  }
  cachedYouTubeAccessToken = credential.accessToken;
  cachedYouTubeUserEmail = result.user.email || result.user.displayName || null;
  return { user: result.user, accessToken: credential.accessToken };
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
