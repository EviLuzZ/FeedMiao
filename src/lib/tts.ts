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
  network?: boolean;
}

export interface NativeTtsEvent {
  utteranceId: string;
  type: 'start' | 'done' | 'error';
  error?: string;
}

interface SfogliaTtsNativeBridge {
  SfogliaNative?: {
    hasNativeTts?: () => boolean;
    listTtsVoices?: (reqId: string) => void;
    speakNativeTts?: (
      utteranceId: string,
      text: string,
      voiceName: string,
      rate: number
    ) => void;
    stopNativeTts?: () => void;
    openTtsSettings?: () => boolean;
  };
  __sfogliaTtsVoicesCallback?: (reqId: string, payloadJson: string) => void;
  __sfogliaTtsCallback?: (payloadJson: string) => void;
}

function getTtsBridge(): SfogliaTtsNativeBridge['SfogliaNative'] | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as SfogliaTtsNativeBridge;
  return win.SfogliaNative ?? null;
}

export function hasNativeAndroidTts(): boolean {
  const bridge = getTtsBridge();
  return Boolean(
    bridge &&
      typeof bridge.hasNativeTts === 'function' &&
      typeof bridge.speakNativeTts === 'function' &&
      bridge.hasNativeTts()
  );
}

export function canUseBrowserSpeech(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance === 'function'
  );
}

export function canUseDeviceSpeech(): boolean {
  return hasNativeAndroidTts() || canUseBrowserSpeech();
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
    headers: {
      'Content-Type': 'application/json',
      'X-FeedMiao-Client': '1',
    },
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

const pendingVoiceRequests = new Map<string, (voices: DeviceVoiceOption[]) => void>();
let ttsVoiceReqSeq = 0;

function ensureNativeVoiceCallbackInstalled() {
  if (typeof window === 'undefined') return;
  const win = window as unknown as SfogliaTtsNativeBridge;
  if (win.__sfogliaTtsVoicesCallback) return;
  win.__sfogliaTtsVoicesCallback = (reqId: string, payloadJson: string) => {
    const resolver = pendingVoiceRequests.get(reqId);
    if (!resolver) return;
    pendingVoiceRequests.delete(reqId);
    try {
      const parsed = JSON.parse(payloadJson) as {
        ok?: boolean;
        voices?: Array<{
          uri?: string;
          name?: string;
          lang?: string;
          network?: boolean;
        }>;
      };
      const clean: DeviceVoiceOption[] = Array.isArray(parsed.voices)
        ? parsed.voices
            .filter(
              (v): v is { uri: string; name: string; lang?: string; network?: boolean } =>
                Boolean(v && typeof v.uri === 'string' && typeof v.name === 'string')
            )
            .map((v) => ({
              uri: v.uri,
              name: v.name,
              lang: typeof v.lang === 'string' ? v.lang : 'it-IT',
              network: Boolean(v.network),
            }))
        : [];
      resolver(clean);
    } catch {
      resolver([]);
    }
  };
}

export function listDeviceItalianVoices(): Promise<DeviceVoiceOption[]> {
  if (hasNativeAndroidTts()) {
    const bridge = getTtsBridge();
    if (!bridge || typeof bridge.listTtsVoices !== 'function') {
      return Promise.resolve([]);
    }
    ensureNativeVoiceCallbackInstalled();
    const reqId = `ttsv_${Date.now()}_${++ttsVoiceReqSeq}`;
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        pendingVoiceRequests.delete(reqId);
        resolve([]);
      }, 4500);
      pendingVoiceRequests.set(reqId, (voices) => {
        window.clearTimeout(timer);
        resolve(voices);
      });
      try {
        bridge.listTtsVoices?.(reqId);
      } catch {
        window.clearTimeout(timer);
        pendingVoiceRequests.delete(reqId);
        resolve([]);
      }
    });
  }
  return Promise.resolve(listItalianBrowserVoices());
}

const nativeTtsListeners = new Set<(event: NativeTtsEvent) => void>();

function ensureNativeTtsEventCallbackInstalled() {
  if (typeof window === 'undefined') return;
  const win = window as unknown as SfogliaTtsNativeBridge;
  if (win.__sfogliaTtsCallback) return;
  win.__sfogliaTtsCallback = (payloadJson: string) => {
    try {
      const parsed = JSON.parse(payloadJson) as Partial<NativeTtsEvent>;
      if (
        typeof parsed.utteranceId !== 'string' ||
        (parsed.type !== 'start' && parsed.type !== 'done' && parsed.type !== 'error')
      ) {
        return;
      }
      const event: NativeTtsEvent = {
        utteranceId: parsed.utteranceId,
        type: parsed.type,
        error: typeof parsed.error === 'string' ? parsed.error : undefined,
      };
      for (const listener of nativeTtsListeners) {
        listener(event);
      }
    } catch {
      // Ignore malformed native TTS payload
    }
  };
}

export function subscribeNativeTtsEvents(
  listener: (event: NativeTtsEvent) => void
): () => void {
  ensureNativeTtsEventCallbackInstalled();
  nativeTtsListeners.add(listener);
  return () => {
    nativeTtsListeners.delete(listener);
  };
}

export function speakNativeAndroidChunk(
  utteranceId: string,
  text: string,
  voiceUri: string,
  rate: number
): boolean {
  const bridge = getTtsBridge();
  if (!bridge || typeof bridge.speakNativeTts !== 'function') return false;
  try {
    bridge.speakNativeTts(utteranceId, text, voiceUri || '', rate);
    return true;
  } catch {
    return false;
  }
}

export function stopNativeAndroidSpeech() {
  const bridge = getTtsBridge();
  if (!bridge || typeof bridge.stopNativeTts !== 'function') return;
  try {
    bridge.stopNativeTts();
  } catch {
    // Ignore native TTS stop error
  }
}

export function openNativeTtsSettings(): boolean {
  const bridge = getTtsBridge();
  if (!bridge || typeof bridge.openTtsSettings !== 'function') return false;
  try {
    return Boolean(bridge.openTtsSettings());
  } catch {
    return false;
  }
}

export function splitTextIntoSpeechChunks(
  text: string,
  maxChunkLen = 360
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChunkLen) return [clean];

  const sentences = clean.split(/(?<=[.!?…])\s+/);
  const chunks: string[] = [];
  let buffer = '';

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;

    if (sentence.length > maxChunkLen) {
      if (buffer) {
        chunks.push(buffer);
        buffer = '';
      }
      const words = sentence.split(/\s+/);
      let part = '';
      for (const word of words) {
        const candidate = part ? `${part} ${word}` : word;
        if (candidate.length > maxChunkLen && part) {
          chunks.push(part);
          part = word;
        } else {
          part = candidate;
        }
      }
      if (part) chunks.push(part);
      continue;
    }

    const candidate = buffer ? `${buffer} ${sentence}` : sentence;
    if (candidate.length > maxChunkLen && buffer) {
      chunks.push(buffer);
      buffer = sentence;
    } else {
      buffer = candidate;
    }
  }

  if (buffer) chunks.push(buffer);
  return chunks;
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
