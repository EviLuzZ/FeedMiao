import {restrictArticle} from './editorialRegistry.ts';
import { isSafeHttpUrl, type Article } from '../types/feed';

const LS_SAVED_KEY = 'feedmiao_saved_articles_v1';
const MAX_SAVED_ARTICLES = 200;

export interface SavedArticle extends Article {
  savedAt: string;
}

function sanitizeSavedArticle(raw: unknown): SavedArticle | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<SavedArticle>;
  if (
    typeof rec.articleKey !== 'string' ||
    !rec.articleKey.trim() ||
    typeof rec.title !== 'string' ||
    !rec.title.trim() ||
    typeof rec.link !== 'string' ||
    !isSafeHttpUrl(rec.link)
  ) {
    return null;
  }

  return {
    id: typeof rec.id === 'string' && rec.id ? rec.id : rec.articleKey,
    articleKey: rec.articleKey.slice(0, 220),
    feedId: typeof rec.feedId === 'string' ? rec.feedId.slice(0, 128) : '',
    title: rec.title.trim().slice(0, 300),
    link: rec.link.trim().slice(0, 1200),
    sourceName:
      typeof rec.sourceName === 'string' ? rec.sourceName.slice(0, 120) : 'FeedMiao',
    sourceUrl:
      typeof rec.sourceUrl === 'string' && isSafeHttpUrl(rec.sourceUrl)
        ? rec.sourceUrl
        : rec.link,
    faviconUrl:
      typeof rec.faviconUrl === 'string' && isSafeHttpUrl(rec.faviconUrl)
        ? rec.faviconUrl
        : '',
    category:
      typeof rec.category === 'string' && rec.category
        ? rec.category.slice(0, 40)
        : 'Generale',
    author: typeof rec.author === 'string' ? rec.author.slice(0, 80) : '',
    publishedAt: typeof rec.publishedAt === 'string' ? rec.publishedAt : '',
    excerpt: typeof rec.excerpt === 'string' ? rec.excerpt.slice(0, 320) : '',
    paragraphs: Array.isArray(rec.paragraphs)
      ? rec.paragraphs
          .filter((p): p is string => typeof p === 'string')
          .slice(0, 24)
      : [],
    imageUrl:
      typeof rec.imageUrl === 'string' && isSafeHttpUrl(rec.imageUrl)
        ? rec.imageUrl
        : '',
    readMinutes:
      typeof rec.readMinutes === 'number' && Number.isFinite(rec.readMinutes)
        ? Math.max(1, Math.min(60, Math.round(rec.readMinutes)))
        : 1,
    savedAt:
      typeof rec.savedAt === 'string' && rec.savedAt
        ? rec.savedAt
        : new Date().toISOString(),
  };
}

function sortSavedDesc(items: SavedArticle[]): SavedArticle[] {
  return [...items].sort((a, b) => {
    const tA = new Date(a.savedAt).getTime();
    const tB = new Date(b.savedAt).getTime();
    return (Number.isNaN(tB) ? 0 : tB) - (Number.isNaN(tA) ? 0 : tA);
  });
}

export function loadSavedArticles(): SavedArticle[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_SAVED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid: SavedArticle[] = [];
    const seen = new Set<string>();
    for (const item of parsed.slice(0, MAX_SAVED_ARTICLES)) {
      const clean = sanitizeSavedArticle(item);
      if (clean && !seen.has(clean.articleKey)) {
        seen.add(clean.articleKey);
        valid.push(restrictArticle(clean,true));
      }
    }
    const result=sortSavedDesc(valid);
    const migrated=JSON.stringify(result);if(migrated!==raw){try{window.localStorage.setItem(LS_SAVED_KEY,migrated);}catch{/* keep sanitized memory copy */}}
    return result;
  } catch {
    return [];
  }
}

export function saveSavedArticles(items: SavedArticle[]): void {
  if (typeof window === 'undefined') return;
  const trimmed = sortSavedDesc(items.map(a=>restrictArticle(a,true))).slice(0, MAX_SAVED_ARTICLES);
  try {
    window.localStorage.setItem(LS_SAVED_KEY, JSON.stringify(trimmed));
  } catch {
    // Fallback if storage quota is tight: strip paragraphs from older bookmarks
    try {
      const slim = trimmed.slice(0, 120).map((art, idx) => ({
        ...art,
        paragraphs: idx < 40 ? art.paragraphs.slice(0, 10) : [],
      }));
      window.localStorage.setItem(LS_SAVED_KEY, JSON.stringify(slim));
    } catch {
      // Ignore unrecoverable storage quota errors
    }
  }
}

export function toggleSavedArticleList(
  current: SavedArticle[],
  article: Article
): { next: SavedArticle[]; saved: boolean } {
  const exists = current.some((item) => item.articleKey === article.articleKey);
  if (exists) {
    return {
      next: current.filter((item) => item.articleKey !== article.articleKey),
      saved: false,
    };
  }
  const entry: SavedArticle = {
    ...restrictArticle(article,true),
    savedAt: new Date().toISOString(),
  };
  return {
    next: [entry, ...current].slice(0, MAX_SAVED_ARTICLES),
    saved: true,
  };
}

export function mergeImportedSavedArticles(rawList: unknown): number {
  if (!Array.isArray(rawList) || rawList.length === 0) return 0;
  const existing = loadSavedArticles();
  const byKey = new Map<string, SavedArticle>();
  for (const item of existing) {
    byKey.set(item.articleKey, item);
  }
  let added = 0;
  for (const raw of rawList.slice(0, MAX_SAVED_ARTICLES)) {
    const clean = sanitizeSavedArticle(raw);
    if (!clean) continue;
    if (!byKey.has(clean.articleKey)) {
      byKey.set(clean.articleKey, restrictArticle(clean,true));
      added += 1;
    }
  }
  if (added > 0) {
    saveSavedArticles(Array.from(byKey.values()));
  }
  return added;
}
