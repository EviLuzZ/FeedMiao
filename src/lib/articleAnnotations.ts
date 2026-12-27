const LS_ANNOTATIONS_KEY = 'feedmiao_article_annotations_v1';
const LS_COLLECTIONS_KEY = 'feedmiao_saved_collections_v1';
const MAX_ANNOTATIONS = 300;
const MAX_HIGHLIGHTS_PER_ARTICLE = 16;
const MAX_COLLECTIONS = 24;

export interface ArticleAnnotation {
  note: string;
  highlights: string[];
  collection: string;
  updatedAt: string;
}

export type AnnotationsMap = Record<string, ArticleAnnotation>;

export const DEFAULT_COLLECTIONS = ['Da leggere', 'Importanti', 'Studio'] as const;

export function normalizeCollectionName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 32);
}

export function loadSavedCollections(): string[] {
  if (typeof window === 'undefined') return [...DEFAULT_COLLECTIONS];
  try {
    const raw = window.localStorage.getItem(LS_COLLECTIONS_KEY);
    if (!raw) return [...DEFAULT_COLLECTIONS];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [...DEFAULT_COLLECTIONS];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item !== 'string') continue;
      const clean = normalizeCollectionName(item);
      if (!clean) continue;
      const lower = clean.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      out.push(clean);
      if (out.length >= MAX_COLLECTIONS) break;
    }
    return out;
  } catch {
    return [...DEFAULT_COLLECTIONS];
  }
}

export function saveSavedCollections(collections: readonly string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LS_COLLECTIONS_KEY,
      JSON.stringify(collections.slice(0, MAX_COLLECTIONS))
    );
  } catch {
    // Ignore storage error
  }
}

export function sanitizeAnnotation(raw: unknown): ArticleAnnotation | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<ArticleAnnotation>;
  const note = typeof rec.note === 'string' ? rec.note.slice(0, 2000) : '';
  const highlights = Array.isArray(rec.highlights)
    ? Array.from(
        new Set(
          rec.highlights
            .filter((h): h is string => typeof h === 'string')
            .map((h) => h.trim().slice(0, 600))
            .filter(Boolean)
        )
      ).slice(0, MAX_HIGHLIGHTS_PER_ARTICLE)
    : [];
  const collection =
    typeof rec.collection === 'string' ? normalizeCollectionName(rec.collection) : '';
  if (!note.trim() && highlights.length === 0 && !collection) return null;
  return {
    note,
    highlights,
    collection,
    updatedAt:
      typeof rec.updatedAt === 'string' && rec.updatedAt
        ? rec.updatedAt
        : new Date().toISOString(),
  };
}

export function loadArticleAnnotations(): AnnotationsMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LS_ANNOTATIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: AnnotationsMap = {};
    const entries = Object.entries(parsed as Record<string, unknown>).slice(0, MAX_ANNOTATIONS);
    for (const [key, val] of entries) {
      if (!key.trim()) continue;
      const clean = sanitizeAnnotation(val);
      if (clean) out[key] = clean;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveArticleAnnotations(map: AnnotationsMap): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map);
    if (entries.length > MAX_ANNOTATIONS) {
      entries.sort((a, b) =>
        (b[1].updatedAt || '').localeCompare(a[1].updatedAt || '')
      );
      const trimmed: AnnotationsMap = {};
      for (const [k, v] of entries.slice(0, MAX_ANNOTATIONS)) {
        trimmed[k] = v;
      }
      window.localStorage.setItem(LS_ANNOTATIONS_KEY, JSON.stringify(trimmed));
      return;
    }
    window.localStorage.setItem(LS_ANNOTATIONS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage error
  }
}

export function updateAnnotationForKey(
  map: AnnotationsMap,
  articleKey: string,
  patch: Partial<Pick<ArticleAnnotation, 'note' | 'highlights' | 'collection'>>
): AnnotationsMap {
  const prev: ArticleAnnotation = map[articleKey] ?? {
    note: '',
    highlights: [],
    collection: '',
    updatedAt: new Date().toISOString(),
  };
  const nextEntry = sanitizeAnnotation({
    note: patch.note !== undefined ? patch.note : prev.note,
    highlights: patch.highlights !== undefined ? patch.highlights : prev.highlights,
    collection: patch.collection !== undefined ? patch.collection : prev.collection,
    updatedAt: new Date().toISOString(),
  });
  const nextMap = { ...map };
  if (nextEntry) {
    nextMap[articleKey] = nextEntry;
  } else {
    delete nextMap[articleKey];
  }
  return nextMap;
}
