import { API_BASE_URL, apiUrl } from './api';
import { hasNativeAndroidFetcher } from './clientRss';
import type { Article, FullArticleContent } from '../types/feed';

const LS_SUMMARIES_KEY = 'feedmiao_summaries_v1';
const MAX_CACHED_SUMMARIES = 100;

export interface ArticleSummary {
  overview: string;
  keyPoints: string[];
  generatedAt: string;
  source: 'full' | 'rss' | 'offline';
}

interface StoredSummaryMap {
  [articleKey: string]: ArticleSummary;
}

function readSummaryStore(): StoredSummaryMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LS_SUMMARIES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    return parsed as StoredSummaryMap;
  } catch {
    return {};
  }
}

function writeSummaryStore(store: StoredSummaryMap): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(store);
    if (entries.length > MAX_CACHED_SUMMARIES) {
      entries.sort((a, b) => {
        const tA = new Date(a[1]?.generatedAt || 0).getTime();
        const tB = new Date(b[1]?.generatedAt || 0).getTime();
        return (Number.isNaN(tB) ? 0 : tB) - (Number.isNaN(tA) ? 0 : tA);
      });
      const trimmed: StoredSummaryMap = {};
      for (const [k, v] of entries.slice(0, MAX_CACHED_SUMMARIES)) {
        trimmed[k] = v;
      }
      window.localStorage.setItem(LS_SUMMARIES_KEY, JSON.stringify(trimmed));
      return;
    }
    window.localStorage.setItem(LS_SUMMARIES_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedSummary(articleKey: string): ArticleSummary | null {
  if (!articleKey) return null;
  const store = readSummaryStore();
  const entry = store[articleKey];
  if (
    entry &&
    typeof entry.overview === 'string' &&
    entry.overview.trim() &&
    Array.isArray(entry.keyPoints)
  ) {
    return entry;
  }
  return null;
}

export function cacheSummary(articleKey: string, summary: ArticleSummary): void {
  if (!articleKey) return;
  const store = readSummaryStore();
  store[articleKey] = summary;
  writeSummaryStore(store);
}

export function buildArticleTextForSummary(
  article: Article,
  fullContent: FullArticleContent | null
): string {
  const parts: string[] = [];

  if (fullContent && fullContent.blocks.length > 0) {
    for (const block of fullContent.blocks) {
      if (block.type === 'heading' || block.type === 'paragraph' || block.type === 'quote') {
        if (block.text.trim()) parts.push(block.text.trim());
      } else if (block.type === 'list' && block.items.length > 0) {
        for (const item of block.items) {
          if (item.trim()) parts.push(`- ${item.trim()}`);
        }
      }
    }
  }

  const fullText = parts.join('\n\n');
  if (fullText.length >= 160) {
    return fullText.slice(0, 18000);
  }

  const rssParts =
    article.paragraphs.length > 0
      ? article.paragraphs
      : article.excerpt
        ? [article.excerpt]
        : [];
  const rssText = rssParts.join('\n\n').trim();
  return (rssText.length > fullText.length ? rssText : fullText).slice(0, 18000);
}

export async function requestArticleSummary(
  article: Article,
  fullContent: FullArticleContent | null,
  signal?: AbortSignal
): Promise<ArticleSummary> {
  if (hasNativeAndroidFetcher() && !API_BASE_URL) {
    throw new Error(
      'Il riassunto con Gemini richiede un server backend collegato e non è disponibile nella versione APK standalone.'
    );
  }

  const text = buildArticleTextForSummary(article, fullContent);

  let response: Response;
  try {
    response = await fetch(apiUrl('/api/ai/summarize'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: article.title,
        sourceName: article.sourceName,
        url: article.link,
        text,
      }),
      signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new Error(
      'Impossibile raggiungere il servizio di riassunto. Controlla la connessione e riprova.'
    );
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const rawText = await response.text();
  const looksLikeHtml =
    contentType.includes('text/html') || rawText.trimStart().startsWith('<');

  if (looksLikeHtml) {
    throw new Error(
      'Il servizio di riassunto non risponde su questo indirizzo. Verifica che il server dell’app sia aggiornato e raggiungibile.'
    );
  }

  let data: Record<string, unknown> = {};
  try {
    data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }

  if (!response.ok) {
    const serverMessage =
      typeof data.error === 'string' && data.error.trim() ? data.error.trim() : '';
    throw new Error(
      serverMessage || 'Non è stato possibile generare il riassunto in questo momento.'
    );
  }

  const overview =
    typeof data.overview === 'string' ? data.overview.trim() : '';
  const keyPoints = Array.isArray(data.keyPoints)
    ? data.keyPoints
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
        .slice(0, 5)
    : [];

  if (!overview) {
    throw new Error('Risposta di riassunto non valida. Riprova tra poco.');
  }

  const summary: ArticleSummary = {
    overview,
    keyPoints,
    generatedAt: new Date().toISOString(),
    source: data.source === 'full' ? 'full' : 'rss',
  };
  cacheSummary(article.articleKey, summary);
  return summary;
}

const IT_STOP_WORDS = new Set([
  'il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'uno', 'una', 'del', 'dello', 'della',
  'dei', 'degli', 'delle', 'al', 'allo', 'alla', 'ai', 'agli', 'alle', 'dal',
  'dallo', 'dalla', 'dai', 'dagli', 'dalle', 'nel', 'nello', 'nella', 'nei',
  'negli', 'nelle', 'sul', 'sullo', 'sulla', 'sui', 'sugli', 'sulle', 'di', 'a',
  'da', 'in', 'con', 'su', 'per', 'tra', 'fra', 'che', 'e', 'ed', 'o', 'od', 'ma',
  'però', 'se', 'non', 'più', 'meno', 'anche', 'come', 'quando', 'dove', 'sono',
  'era', 'stato', 'stata', 'stati', 'state', 'essere', 'avere', 'ha', 'hanno',
  'aveva', 'avevano', 'fare', 'fatto', 'può', 'possono', 'questo', 'questa',
  'questi', 'queste', 'quello', 'quella', 'quelli', 'quelle', 'suo', 'sua', 'suoi',
  'sue', 'loro', 'nostro', 'nostra', 'vostro', 'vostra', 'tutto', 'tutta', 'tutti',
  'tutte', 'molto', 'molta', 'molti', 'molte', 'già', 'ancora', 'solo', 'sempre',
  'dopo', 'prima', 'poi', 'mentre', 'invece', 'così', 'qui', 'qua', 'cui', 'chi',
  'quale', 'quali', 'cosa', 'ogni', 'altro', 'altra', 'altri', 'altre', 'uno',
  'due', 'tre', 'the', 'and', 'for', 'that', 'with', 'from', 'this', 'are', 'was',
]);

function tokenizeWords(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter(
    (w) => !IT_STOP_WORDS.has(w)
  );
}

function splitSentences(rawText: string): string[] {
  const cleaned = rawText
    .replace(/\r/g, '\n')
    .split(/\n+/)
    .map((line) => line.replace(/^[-•*]\s*/, '').trim())
    .filter((line) => line.length >= 25);

  const out: string[] = [];
  for (const para of cleaned) {
    const pieces = para.split(/(?<=[.!?])\s+(?=[A-ZÀ-ÖØ-Ý0-9«"“])/);
    for (const p of pieces) {
      const s = p.trim();
      if (s.length >= 35 && s.length <= 360) {
        out.push(s);
      }
    }
  }
  return out;
}

/**
 * Deterministic on-device extractive sentence selector.
 * Never calls any AI API and returns verbatim sentences directly from the article.
 */
export function buildOfflineExtractiveSummary(
  article: Article,
  fullContent: FullArticleContent | null
): ArticleSummary | null {
  const text = buildArticleTextForSummary(article, fullContent);
  const sentences = splitSentences(text);
  if (sentences.length === 0) {
    const fallback = (article.excerpt || '').trim();
    if (fallback.length < 30) return null;
    return {
      overview: fallback,
      keyPoints: [],
      generatedAt: new Date().toISOString(),
      source: 'offline',
    };
  }

  const freq = new Map<string, number>();
  for (const s of sentences) {
    for (const w of tokenizeWords(s)) {
      freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }
  const titleWords = new Set(tokenizeWords(article.title));

  const scored = sentences.map((sentence, idx) => {
    const words = tokenizeWords(sentence);
    const uniqueWords = new Set(words);
    let score = 0;
    for (const w of uniqueWords) {
      score += freq.get(w) ?? 0;
      if (titleWords.has(w)) score += 2.2;
    }
    const normFactor = Math.max(4, Math.sqrt(uniqueWords.size));
    score /= normFactor;
    if (idx === 0) score *= 1.25;
    else if (idx === 1) score *= 1.1;
    if (sentence.length > 260) score *= 0.9;
    return { sentence, idx, score };
  });

  // Always prefer the highest-scoring opening context for overview
  const firstCandidate =
    scored[0].score >= (scored[1]?.score ?? 0) * 0.72
      ? scored[0]
      : scored.reduce((best, cur) => (cur.score > best.score ? cur : best), scored[0]);

  const remaining = scored
    .filter((item) => item.idx !== firstCandidate.idx)
    .sort((a, b) => b.score - a.score);

  const selectedBullets: typeof scored = [];
  for (const candidate of remaining) {
    if (selectedBullets.length >= 3) break;
    const candTokens = new Set(tokenizeWords(candidate.sentence));
    const isNearDuplicate = [...selectedBullets, firstCandidate].some((picked) => {
      const pickedTokens = tokenizeWords(picked.sentence);
      if (pickedTokens.length === 0 || candTokens.size === 0) return false;
      const overlap = pickedTokens.filter((w) => candTokens.has(w)).length;
      return overlap / Math.min(pickedTokens.length, candTokens.size) > 0.65;
    });
    if (!isNearDuplicate) {
      selectedBullets.push(candidate);
    }
  }

  selectedBullets.sort((a, b) => a.idx - b.idx);

  return {
    overview: firstCandidate.sentence,
    keyPoints: selectedBullets.map((b) => b.sentence),
    generatedAt: new Date().toISOString(),
    source: 'offline',
  };
}
