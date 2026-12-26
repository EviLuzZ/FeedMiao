import { isSafeHttpUrl } from '../types/feed';

export type SharedUrlKind = 'amazon' | 'telegram' | 'youtube' | 'reddit' | 'web';

export interface IncomingSharedPayload {
  url: string;
  title: string;
  kind: SharedUrlKind;
}

const URL_EXTRACT_RE = /https?:\/\/[^\s<>"')]+/i;

function isHostOrSubdomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

export function classifySharedUrl(rawUrl: string): SharedUrlKind {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
    if (/(^|\.)amazon\./i.test(host) || host === 'amzn.eu' || host === 'amzn.to' || host === 'a.co') {
      return 'amazon';
    }
    if (host === 't.me' || host === 'telegram.me') {
      return 'telegram';
    }
    if (isHostOrSubdomain(host, 'youtube.com') || host === 'youtu.be') {
      return 'youtube';
    }
    if (isHostOrSubdomain(host, 'reddit.com') || host === 'redd.it') {
      return 'reddit';
    }
  } catch {
    // Fallback
  }
  return 'web';
}

export function extractSharedPayloadFromText(
  rawText: string,
  rawTitle = ''
): IncomingSharedPayload | null {
  const combined = `${rawText || ''} ${rawTitle || ''}`.trim();
  if (!combined) return null;
  const match = combined.match(URL_EXTRACT_RE);
  if (!match) return null;
  const candidate = match[0].replace(/[.,;!?]+$/, '');
  if (!isSafeHttpUrl(candidate)) return null;
  const cleanTitle = (rawTitle || '')
    .trim()
    .slice(0, 180);
  return {
    url: candidate,
    title: cleanTitle && cleanTitle !== candidate ? cleanTitle : '',
    kind: classifySharedUrl(candidate),
  };
}

export function drainPendingAndroidShare(): IncomingSharedPayload | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SfogliaNative?: {
      drainPendingSharedPayload?: () => string;
    };
  };
  if (typeof win.SfogliaNative?.drainPendingSharedPayload !== 'function') {
    return null;
  }
  try {
    const raw = win.SfogliaNative.drainPendingSharedPayload();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { text?: string; title?: string; url?: string };
    return extractSharedPayloadFromText(
      parsed.url || parsed.text || '',
      parsed.title || ''
    );
  } catch {
    return null;
  }
}

export function consumeUrlShareParams(): IncomingSharedPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const sharedUrl = params.get('share') || params.get('url') || params.get('text') || '';
    const sharedTitle = params.get('title') || '';
    if (!sharedUrl.trim()) return null;
    const payload = extractSharedPayloadFromText(sharedUrl, sharedTitle);
    // Clean URL params so refreshing does not re-trigger the modal
    params.delete('share');
    params.delete('url');
    params.delete('text');
    params.delete('title');
    const qs = params.toString();
    const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', nextUrl);
    return payload;
  } catch {
    return null;
  }
}
