import { apiUrl } from './api';
import type { Article, FullArticleContent } from '../types/feed';

const LS_SUMMARIES_KEY = 'feedmiao_summaries_v1';
const MAX_CACHED_SUMMARIES = 100;

export interface ArticleSummary {
  overview: string;
  keyPoints: string[];
  generatedAt: string;
  source: 'full' | 'rss';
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

  const rawText = await response.text();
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
