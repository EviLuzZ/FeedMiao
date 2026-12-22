import type { Article, FullArticleContent } from '../types/feed';
import { apiUrl } from './api';

export type TtsVoiceId = 'Kore' | 'Zephyr' | 'Charon' | 'Puck' | 'Fenrir';
export type TtsRate = 0.9 | 1 | 1.15 | 1.25 | 1.5;

export interface TtsVoiceOption {
  id: TtsVoiceId;
  name: string;
  tone: string;
  description: string;
  sampleText: string;
}

export const DEFAULT_TTS_VOICE: TtsVoiceId = 'Kore';
export const DEFAULT_TTS_RATE: TtsRate = 1;

export const TTS_RATE_OPTIONS: readonly TtsRate[] = [0.9, 1, 1.15, 1.25, 1.5];

export const VALID_TTS_VOICES: readonly TtsVoiceId[] = [
  'Kore',
  'Zephyr',
  'Charon',
  'Puck',
  'Fenrir',
];

export const TTS_VOICE_OPTIONS: TtsVoiceOption[] = [
  {
    id: 'Kore',
    name: 'Chiara',
    tone: 'Giornalistica',
    description: 'Chiara, calda ed equilibrata, ideale per le notizie.',
    sampleText: 'Ciao, sono Chiara. Leggerò i tuoi articoli con tono chiaro e naturale.',
  },
  {
    id: 'Zephyr',
    name: 'Sofia',
    tone: 'Narrativa',
    description: 'Morbida e luminosa, perfetta per approfondimenti e storie.',
    sampleText: 'Ciao, sono Sofia. Accompagno le tue letture con una voce rilassante e scorrevole.',
  },
  {
    id: 'Charon',
    name: 'Marco',
    tone: 'Profonda',
    description: 'Calma e posata, in stile documentario radiofonico.',
    sampleText: 'Ciao, sono Marco. Una voce calma e profonda per seguire ogni dettaglio con attenzione.',
  },
  {
    id: 'Puck',
    name: 'Luca',
    tone: 'Vivace',
    description: 'Brillante, espressiva e dinamica per letture veloci.',
    sampleText: 'Ciao, sono Luca! Ecco le notizie di oggi lette con ritmo vivace ed energia.',
  },
  {
    id: 'Fenrir',
    name: 'Davide',
    tone: 'Decisa',
    description: 'Autorevole e nitida, pensata per rassegne stampa.',
    sampleText: 'Ciao, sono Davide. Un tono nitido e autorevole per la tua rassegna stampa quotidiana.',
  },
];

export function getTtsVoiceOption(id: TtsVoiceId): TtsVoiceOption {
  return TTS_VOICE_OPTIONS.find((v) => v.id === id) ?? TTS_VOICE_OPTIONS[0];
}

export function formatTtsRate(rate: number): string {
  if (rate === 1) return '1×';
  return `${String(rate).replace('.', ',')}×`;
}

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

const MAX_SPEECH_CHARS = 4200;

function trimAtSentenceBoundary(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const slice = text.slice(0, maxChars);
  const lastPeriod = Math.max(
    slice.lastIndexOf('. '),
    slice.lastIndexOf('! '),
    slice.lastIndexOf('? ')
  );
  if (lastPeriod > maxChars * 0.55) {
    return slice.slice(0, lastPeriod + 1).trim();
  }
  const lastSpace = slice.lastIndexOf(' ');
  return (lastSpace > 0 ? slice.slice(0, lastSpace) : slice).trim();
}

export function buildArticleSpeechText(
  article: Article,
  fullContent: FullArticleContent | null
): string {
  const parts: string[] = [];
  const cleanTitle = article.title.replace(/\s+/g, ' ').trim();
  if (cleanTitle) {
    parts.push(cleanTitle.endsWith('.') || cleanTitle.endsWith('?') || cleanTitle.endsWith('!') ? cleanTitle : `${cleanTitle}.`);
  }

  if (fullContent && fullContent.blocks.length > 0) {
    for (const block of fullContent.blocks) {
      if (block.type === 'image') continue;
      if (block.type === 'list') {
        const joined = block.items
          .map((item) => item.replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .join('. ');
        if (joined) parts.push(joined);
      } else if (block.text) {
        const clean = block.text.replace(/\s+/g, ' ').trim();
        if (clean) parts.push(clean);
      }
    }
  } else if (article.paragraphs.length > 0) {
    for (const p of article.paragraphs) {
      const clean = p.replace(/\s+/g, ' ').trim();
      if (clean && clean !== cleanTitle) parts.push(clean);
    }
  } else if (article.excerpt) {
    const clean = article.excerpt.replace(/\s+/g, ' ').trim();
    if (clean) parts.push(clean);
  }

  const combined = parts.join(' ').replace(/\s+/g, ' ').trim();
  return trimAtSentenceBoundary(combined, MAX_SPEECH_CHARS);
}

const MAX_CLIENT_AUDIO_CACHE = 10;
const clientAudioUrlCache = new Map<string, string>();

function makeCacheKey(text: string, voice: TtsVoiceId): string {
  let hash = 5381;
  const raw = `${voice}|${text}`;
  for (let i = 0; i < raw.length; i++) {
    hash = ((hash << 5) + hash + raw.charCodeAt(i)) >>> 0;
  }
  return `${voice}_${raw.length}_${hash.toString(36)}`;
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

function storeCachedAudioUrl(key: string, url: string) {
  if (clientAudioUrlCache.has(key)) {
    const existing = clientAudioUrlCache.get(key);
    if (existing && existing !== url) {
      URL.revokeObjectURL(existing);
    }
    clientAudioUrlCache.delete(key);
  }
  clientAudioUrlCache.set(key, url);
  while (clientAudioUrlCache.size > MAX_CLIENT_AUDIO_CACHE) {
    const oldestKey = clientAudioUrlCache.keys().next().value;
    if (!oldestKey) break;
    const oldestUrl = clientAudioUrlCache.get(oldestKey);
    clientAudioUrlCache.delete(oldestKey);
    if (oldestUrl) URL.revokeObjectURL(oldestUrl);
  }
}

export class TtsApiError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = 'TtsApiError';
    this.code = code;
  }
}

export interface DeviceVoiceOption {
  uri: string;
  name: string;
  lang: string;
}

let cachedAiUnavailableReason: string | null = null;

export function getAiTtsUnavailableReason(): string | null {
  return cachedAiUnavailableReason;
}

export function setAiTtsUnavailableReason(reason: string | null) {
  cachedAiUnavailableReason = reason;
}

export async function synthesizeAiSpeech(
  text: string,
  voice: TtsVoiceId,
  signal?: AbortSignal
): Promise<string> {
  const cleanText = text.replace(/\s+/g, ' ').trim();
  if (!cleanText) {
    throw new TtsApiError('Testo dell’articolo vuoto.', 'EMPTY_TEXT');
  }

  const key = makeCacheKey(cleanText, voice);
  const cachedUrl = clientAudioUrlCache.get(key);
  if (cachedUrl) {
    return cachedUrl;
  }

  const res = await fetch(apiUrl('/api/tts/speak'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      text: cleanText,
      voice,
    }),
  });

  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    throw new TtsApiError('Voce AI non raggiungibile su questo server.', 'TTS_SERVER_UNAVAILABLE');
  }

  const data = (await res.json()) as {
    audioBase64?: string;
    mimeType?: string;
    error?: string;
    code?: string;
  };

  if (!res.ok || !data.audioBase64) {
    const code = data.code || (res.status === 402 ? 'TTS_CREDITS_DEPLETED' : 'TTS_ERROR');
    if (code === 'TTS_CREDITS_DEPLETED' || code === 'TTS_UNAVAILABLE') {
      cachedAiUnavailableReason =
        code === 'TTS_CREDITS_DEPLETED'
          ? 'Le voci AI richiedono crediti API attivi sul progetto.'
          : 'Servizio voci AI non configurato sul server.';
    }
    throw new TtsApiError(data.error || 'Impossibile generare la voce AI.', code);
  }

  cachedAiUnavailableReason = null;
  const url = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
  storeCachedAudioUrl(key, url);
  return url;
}

export function canUseBrowserSpeech(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance === 'function'
  );
}

export function listItalianBrowserVoices(): DeviceVoiceOption[] {
  if (!canUseBrowserSpeech()) return [];
  const voices = window.speechSynthesis.getVoices();
  const seen = new Set<string>();
  const italian: DeviceVoiceOption[] = [];

  for (const v of voices) {
    if (!v.lang.toLowerCase().startsWith('it')) continue;
    const label = v.name.trim() || v.voiceURI;
    const dedupeKey = label.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    italian.push({
      uri: v.voiceURI,
      name: label,
      lang: v.lang,
    });
  }

  return italian;
}

export function pickItalianBrowserVoice(preferredUri?: string): SpeechSynthesisVoice | null {
  if (!canUseBrowserSpeech()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  if (preferredUri) {
    const match = voices.find((v) => v.voiceURI === preferredUri);
    if (match) return match;
  }
  return (
    voices.find((v) => v.lang.toLowerCase() === 'it-it') ||
    voices.find((v) => v.lang.toLowerCase().startsWith('it')) ||
    null
  );
}

export function stopBrowserSpeech() {
  if (!canUseBrowserSpeech()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser speech cancel error
  }
}
