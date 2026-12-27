import type { AmazonProduct } from './amazon';
import type { SavedArticle } from './savedArticles';
import type { TelegramChannel } from './telegram';
import type { YouTubeVideoItem } from './youtube';
import { isSafeHttpUrl, type Article, type FeedSource } from '../types/feed';

export type UniversalSearchType =
  | 'all'
  | 'rss'
  | 'telegram'
  | 'youtube'
  | 'saved'
  | 'amazon';

export type UniversalSearchItemType = Exclude<UniversalSearchType, 'all'>;

export interface UniversalSearchResult {
  id: string;
  type: UniversalSearchItemType;
  title: string;
  subtitle: string;
  snippet: string;
  publishedAt?: string;
  score: number;
  url?: string;
  article?: Article;
  amazonProduct?: AmazonProduct;
  youtubeChannelId?: string;
  priceLabel?: string;
}

export interface UniversalSearchCounts {
  all: number;
  rss: number;
  telegram: number;
  youtube: number;
  saved: number;
  amazon: number;
}

export interface UniversalSearchInput {
  articles: readonly Article[];
  telegramPostsByChannel: Record<string, Article[]>;
  telegramChannels: readonly TelegramChannel[];
  youtubeVideos: readonly YouTubeVideoItem[];
  youtubeFeeds: readonly FeedSource[];
  savedArticles: readonly SavedArticle[];
  amazonProducts: readonly AmazonProduct[];
}

export interface UniversalSearchOutput {
  results: UniversalSearchResult[];
  counts: UniversalSearchCounts;
}

const MAX_RESULTS_PER_TYPE = 30;
const MAX_TOTAL_RESULTS = 80;

function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatPriceSimple(price: number | null, currency: string): string {
  if (price === null || !Number.isFinite(price)) return 'Prezzo n.d.';
  try {
    return new Intl.NumberFormat('it-IT', {
      style: 'currency',
      currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : 'EUR',
    }).format(price);
  } catch {
    return `${price.toFixed(2).replace('.', ',')} €`;
  }
}

function scoreMatch(
  queryNorm: string,
  tokens: readonly string[],
  titleNorm: string,
  metaNorm: string,
  bodyNorm: string,
  publishedAt?: string
): number {
  if (tokens.length === 0) return 0;

  const combined = `${titleNorm} ${metaNorm} ${bodyNorm}`;
  for (const tok of tokens) {
    if (!combined.includes(tok)) return 0;
  }

  let score = 0;
  if (titleNorm.includes(queryNorm)) score += 120;
  else if (tokens.every((tok) => titleNorm.includes(tok))) score += 80;

  if (titleNorm.startsWith(queryNorm)) score += 45;
  else if (tokens.some((tok) => titleNorm.startsWith(tok))) score += 20;

  for (const tok of tokens) {
    if (titleNorm.includes(tok)) score += 18;
    else if (metaNorm.includes(tok)) score += 10;
    else if (bodyNorm.includes(tok)) score += 5;
  }

  if (publishedAt) {
    const ms = Date.parse(publishedAt);
    if (Number.isFinite(ms)) {
      const ageHours = Math.max(0, (Date.now() - ms) / 3_600_000);
      if (ageHours < 24) score += 12;
      else if (ageHours < 72) score += 6;
      else if (ageHours < 24 * 7) score += 2;
    }
  }

  return score;
}

export function runUniversalSearch(
  rawQuery: string,
  input: UniversalSearchInput,
  filterType: UniversalSearchType = 'all'
): UniversalSearchOutput {
  const queryNorm = normalizeSearch(rawQuery);
  const tokens = queryNorm ? queryNorm.split(' ').filter(Boolean) : [];

  const counts: UniversalSearchCounts = {
    all: 0,
    rss: 0,
    telegram: 0,
    youtube: 0,
    saved: 0,
    amazon: 0,
  };

  if (tokens.length === 0) {
    return { results: [], counts };
  }

  const byType: Record<UniversalSearchItemType, UniversalSearchResult[]> = {
    rss: [],
    telegram: [],
    youtube: [],
    saved: [],
    amazon: [],
  };

  // 1. RSS articles
  for (const art of input.articles) {
    const score = scoreMatch(
      queryNorm,
      tokens,
      normalizeSearch(art.title),
      normalizeSearch(`${art.sourceName} ${art.category} ${art.author || ''}`),
      normalizeSearch(art.excerpt || ''),
      art.publishedAt
    );
    if (score > 0) {
      byType.rss.push({
        id: `rss:${art.articleKey}`,
        type: 'rss',
        title: art.title,
        subtitle: [art.sourceName, art.category].filter(Boolean).join(' · '),
        snippet: art.excerpt || '',
        publishedAt: art.publishedAt,
        score,
        url: isSafeHttpUrl(art.link) ? art.link : undefined,
        article: art,
      });
    }
  }

  // 2. Telegram posts (from cached/loaded channel posts)
  const channelNameById = new Map<string, string>();
  for (const ch of input.telegramChannels) {
    channelNameById.set(ch.id, ch.name || `@${ch.username}`);
  }
  const seenTgKeys = new Set<string>();
  for (const [channelId, posts] of Object.entries(input.telegramPostsByChannel)) {
    if (!Array.isArray(posts)) continue;
    const chLabel = channelNameById.get(channelId) || 'Telegram';
    for (const post of posts) {
      if (seenTgKeys.has(post.articleKey)) continue;
      seenTgKeys.add(post.articleKey);
      const score = scoreMatch(
        queryNorm,
        tokens,
        normalizeSearch(post.title),
        normalizeSearch(`${post.sourceName || chLabel} Telegram ${post.author || ''}`),
        normalizeSearch(post.excerpt || ''),
        post.publishedAt
      );
      if (score > 0) {
        byType.telegram.push({
          id: `tg:${post.articleKey}`,
          type: 'telegram',
          title: post.title,
          subtitle: post.sourceName || chLabel,
          snippet: post.excerpt || '',
          publishedAt: post.publishedAt,
          score,
          url: isSafeHttpUrl(post.link) ? post.link : undefined,
          article: post,
        });
      }
    }
  }

  // 3. YouTube videos (and followed channels if no videos cached for them yet)
  const seenYtIds = new Set<string>();
  for (const video of input.youtubeVideos) {
    if (seenYtIds.has(video.url || video.videoId)) continue;
    seenYtIds.add(video.url || video.videoId);
    const score = scoreMatch(
      queryNorm,
      tokens,
      normalizeSearch(video.title),
      normalizeSearch(`${video.channelTitle} YouTube`),
      normalizeSearch(video.description || ''),
      video.publishedAt
    );
    if (score > 0) {
      byType.youtube.push({
        id: `yt:${video.videoId}`,
        type: 'youtube',
        title: video.title,
        subtitle: video.channelTitle || 'YouTube',
        snippet: video.description || '',
        publishedAt: video.publishedAt,
        score,
        url: isSafeHttpUrl(video.url) ? video.url : undefined,
        youtubeChannelId: video.channelId,
      });
    }
  }
  for (const feed of input.youtubeFeeds) {
    const score = scoreMatch(
      queryNorm,
      tokens,
      normalizeSearch(feed.name),
      normalizeSearch(`Canale YouTube ${feed.category}`),
      normalizeSearch(feed.siteUrl || '')
    );
    if (score > 0) {
      byType.youtube.push({
        id: `ytch:${feed.id}`,
        type: 'youtube',
        title: feed.name,
        subtitle: 'Canale YouTube seguito',
        snippet: feed.siteUrl || '',
        score: score - 5,
        url: isSafeHttpUrl(feed.siteUrl) ? feed.siteUrl : undefined,
        youtubeChannelId: feed.id,
      });
    }
  }

  // 4. Saved / Favorites
  for (const art of input.savedArticles) {
    const score = scoreMatch(
      queryNorm,
      tokens,
      normalizeSearch(art.title),
      normalizeSearch(`${art.sourceName} ${art.category} Salvati Preferiti`),
      normalizeSearch(art.excerpt || ''),
      art.savedAt || art.publishedAt
    );
    if (score > 0) {
      byType.saved.push({
        id: `saved:${art.articleKey}`,
        type: 'saved',
        title: art.title,
        subtitle: [art.sourceName, art.category].filter(Boolean).join(' · '),
        snippet: art.excerpt || '',
        publishedAt: art.savedAt || art.publishedAt,
        score,
        url: isSafeHttpUrl(art.link) ? art.link : undefined,
        article: art,
      });
    }
  }

  // 5. Amazon products
  for (const prod of input.amazonProducts) {
    const score = scoreMatch(
      queryNorm,
      tokens,
      normalizeSearch(prod.title),
      normalizeSearch(`${prod.domain} ${prod.asin} Amazon`),
      normalizeSearch(
        prod.availability === 'out_of_stock' ? 'non disponibile' : 'disponibile'
      ),
      prod.lastCheckedAt || prod.addedAt
    );
    if (score > 0) {
      byType.amazon.push({
        id: `amz:${prod.id}`,
        type: 'amazon',
        title: prod.title,
        subtitle: [prod.domain, prod.asin].filter(Boolean).join(' · '),
        snippet:
          prod.targetPrice !== null
            ? `Obiettivo ${formatPriceSimple(prod.targetPrice, prod.currency)}`
            : prod.availability === 'out_of_stock'
              ? 'Attualmente non disponibile'
              : 'Monitoraggio prezzo attivo',
        publishedAt: prod.lastCheckedAt || prod.addedAt,
        score,
        url: isSafeHttpUrl(prod.url) ? prod.url : undefined,
        amazonProduct: prod,
        priceLabel: formatPriceSimple(prod.currentPrice, prod.currency),
      });
    }
  }

  const sortResults = (list: UniversalSearchResult[]) =>
    list.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const tA = a.publishedAt ? Date.parse(a.publishedAt) || 0 : 0;
      const tB = b.publishedAt ? Date.parse(b.publishedAt) || 0 : 0;
      return tB - tA;
    });

  (Object.keys(byType) as UniversalSearchItemType[]).forEach((k) => {
    sortResults(byType[k]);
    counts[k] = byType[k].length;
    counts.all += byType[k].length;
  });

  if (filterType !== 'all') {
    return {
      results: byType[filterType].slice(0, MAX_TOTAL_RESULTS),
      counts,
    };
  }

  const combined: UniversalSearchResult[] = [
    ...byType.rss.slice(0, MAX_RESULTS_PER_TYPE),
    ...byType.telegram.slice(0, MAX_RESULTS_PER_TYPE),
    ...byType.youtube.slice(0, MAX_RESULTS_PER_TYPE),
    ...byType.saved.slice(0, MAX_RESULTS_PER_TYPE),
    ...byType.amazon.slice(0, MAX_RESULTS_PER_TYPE),
  ];
  sortResults(combined);

  return {
    results: combined.slice(0, MAX_TOTAL_RESULTS),
    counts,
  };
}
