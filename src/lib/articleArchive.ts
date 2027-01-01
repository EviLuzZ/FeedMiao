import {
  isSafeHttpUrl,
  sortArticlesByDateDesc,
  type Article,
} from '../types/feed.ts';
import { sanitizeArticleBlocks } from './readerLinks.ts';

const LS_ARCHIVE_KEY = 'feedmiao_article_archive_v1';
const MAX_ARCHIVE_ARTICLES = 450;
const FULL_BLOCKS_KEEP_COUNT = 60;
const FULL_TEXT_KEEP_COUNT = 120;
const MAX_FALLBACK_ARCHIVE = 180;

function compactArticleForArchive(
  art: Article,
  keepFullParagraphs: boolean,
  keepBlocks: boolean
): Article {
  const cleanBlocks = keepBlocks ? sanitizeArticleBlocks(art.blocks, 160) : undefined;
  return {
    ...art,
    excerpt: (art.excerpt || '').slice(0, 260),
    paragraphs: keepFullParagraphs
      ? (Array.isArray(art.paragraphs) ? art.paragraphs.slice(0, 120) : [])
      : [],
    ...(cleanBlocks ? { blocks: cleanBlocks } : { blocks: undefined }),
  };
}

function sanitizeStoredArticle(raw: unknown): Article | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<Article>;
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

  const blocks = sanitizeArticleBlocks(rec.blocks, 160);

  return {
    id: typeof rec.id === 'string' && rec.id ? rec.id : rec.articleKey,
    articleKey: rec.articleKey.slice(0, 220),
    feedId: typeof rec.feedId === 'string' ? rec.feedId.slice(0, 128) : '',
    title: rec.title.trim().slice(0, 300),
    link: rec.link.trim().slice(0, 1200),
    sourceName: typeof rec.sourceName === 'string' ? rec.sourceName.slice(0, 120) : 'FeedMiao',
    sourceUrl:
      typeof rec.sourceUrl === 'string' && isSafeHttpUrl(rec.sourceUrl)
        ? rec.sourceUrl
        : rec.link,
    faviconUrl:
      typeof rec.faviconUrl === 'string' && isSafeHttpUrl(rec.faviconUrl)
        ? rec.faviconUrl
        : '',
    category: typeof rec.category === 'string' && rec.category ? rec.category.slice(0, 40) : 'Generale',
    author: typeof rec.author === 'string' ? rec.author.slice(0, 80) : '',
    publishedAt: typeof rec.publishedAt === 'string' ? rec.publishedAt : '',
    excerpt: typeof rec.excerpt === 'string' ? rec.excerpt.slice(0, 260) : '',
    paragraphs: Array.isArray(rec.paragraphs)
      ? rec.paragraphs.filter((p): p is string => typeof p === 'string').slice(0, 120)
      : [],
    ...(blocks ? { blocks } : {}),
    imageUrl:
      typeof rec.imageUrl === 'string' && isSafeHttpUrl(rec.imageUrl)
        ? rec.imageUrl
        : '',
    readMinutes:
      typeof rec.readMinutes === 'number' && Number.isFinite(rec.readMinutes)
        ? Math.max(1, Math.min(60, Math.round(rec.readMinutes)))
        : 1,
  };
}

export function loadArchivedArticles(): Article[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_ARCHIVE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid: Article[] = [];
    for (const item of parsed.slice(0, MAX_ARCHIVE_ARTICLES)) {
      const clean = sanitizeStoredArticle(item);
      if (clean) valid.push(clean);
    }
    return sortArticlesByDateDesc(valid);
  } catch {
    return [];
  }
}

export function saveArchivedArticles(articles: Article[]): void {
  if (typeof window === 'undefined') return;
  const sorted = sortArticlesByDateDesc(articles).slice(0, MAX_ARCHIVE_ARTICLES);
  const compacted = sorted.map((art, idx) =>
    compactArticleForArchive(art, idx < FULL_TEXT_KEEP_COUNT, idx < FULL_BLOCKS_KEEP_COUNT)
  );
  try {
    window.localStorage.setItem(LS_ARCHIVE_KEY, JSON.stringify(compacted));
  } catch {
    // First storage quota fallback: drop structured blocks while keeping paragraphs
    try {
      const withoutBlocks = sorted.map((art, idx) =>
        compactArticleForArchive(art, idx < FULL_TEXT_KEEP_COUNT, false)
      );
      window.localStorage.setItem(LS_ARCHIVE_KEY, JSON.stringify(withoutBlocks));
    } catch {
      // Second storage quota fallback: strip paragraphs and keep fewer recent articles
      try {
        const slim = sorted
          .slice(0, MAX_FALLBACK_ARCHIVE)
          .map((art) => compactArticleForArchive(art, false, false));
        window.localStorage.setItem(LS_ARCHIVE_KEY, JSON.stringify(slim));
      } catch {
        // Ignore unrecoverable storage quota errors
      }
    }
  }
}

/** Avoid re-rendering and serializing archives when a poll returned the same articles. */
export function sameArticle(a:Article,b:Article):boolean {
  if(a===b)return true;
  const ap=Array.isArray(a.paragraphs)?a.paragraphs:[],bp=Array.isArray(b.paragraphs)?b.paragraphs:[];
  const ab=Array.isArray(a.blocks)?a.blocks:[],bb=Array.isArray(b.blocks)?b.blocks:[];
  return a.id===b.id&&a.articleKey===b.articleKey&&a.feedId===b.feedId&&a.title===b.title&&a.link===b.link&&
    a.sourceName===b.sourceName&&a.sourceUrl===b.sourceUrl&&a.faviconUrl===b.faviconUrl&&a.category===b.category&&
    a.author===b.author&&a.publishedAt===b.publishedAt&&a.excerpt===b.excerpt&&a.imageUrl===b.imageUrl&&a.readMinutes===b.readMinutes&&
    ap.length===bp.length&&ap.every((p,i)=>p===bp[i])&&
    ab.length===bb.length&&(ab.length===0||JSON.stringify(ab)===JSON.stringify(bb));
}
export function reuseArticleList(previous:Article[],incoming:Article[]):Article[] {
  const prior=new Map(previous.map(a=>[a.articleKey,a]));
  const updated=incoming.map(a=>{const old=prior.get(a.articleKey);return old&&sameArticle(old,a)?old:a;});
  return previous.length===updated.length&&updated.every((a,i)=>previous[i]===a)?previous:updated;
}

export function mergeArticlesWithArchive(
  existing: Article[],
  incoming: Article[],
  followedFeedIds: ReadonlySet<string>
): { merged: Article[]; newlyAdded: Article[] } {
  const byKey = new Map<string, Article>();

  for (const art of existing) {
    if (art.feedId && !followedFeedIds.has(art.feedId)) {
      continue;
    }
    byKey.set(art.articleKey, art);
  }

  const newlyAdded: Article[] = [];
  for (const art of incoming) {
    if (art.feedId && !followedFeedIds.has(art.feedId)) continue;
    const prev = byKey.get(art.articleKey);
    if (!prev) {
      newlyAdded.push(art);
      byKey.set(art.articleKey, art);
    } else {
      // Prefer fresh incoming copy while keeping any previously resolved image
      const resolvedImage =
        art.imageUrl && isSafeHttpUrl(art.imageUrl)
          ? art.imageUrl
          : prev.imageUrl && isSafeHttpUrl(prev.imageUrl)
            ? prev.imageUrl
            : '';
      const fresh = {...art,imageUrl:resolvedImage};
      byKey.set(art.articleKey,sameArticle(prev,fresh)?prev:fresh);
    }
  }

  const merged = sortArticlesByDateDesc(Array.from(byKey.values())).slice(
    0,
    MAX_ARCHIVE_ARTICLES
  );
  return { merged:merged.length===existing.length&&merged.every((a,i)=>a===existing[i])?existing:merged, newlyAdded };
}

export function getArchiveStorageBytes(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(LS_ARCHIVE_KEY);
    return raw ? raw.length * 2 : 0;
  } catch {
    return 0;
  }
}

export function clearArchivedArticles(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LS_ARCHIVE_KEY);
  } catch {
    // Ignore storage error
  }
}

