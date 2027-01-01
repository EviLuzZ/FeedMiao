import type { Article } from '../types/feed';

export type SearchScope = 'all' | 'rss' | 'telegram' | 'youtube' | 'saved';
export type SearchKind = Exclude<SearchScope, 'all'>;
export type SearchResult =
  | { kind: SearchKind; article: Article; title: string; subtitle: string; key: string };

export function normalizeSearch(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

export function searchContent(
  query: string,
  scope: SearchScope,
  data: { rss: readonly Article[]; telegram: readonly Article[]; youtube: readonly Article[]; saved: readonly Article[] },
): SearchResult[] {
  const tokens = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const matches = (value: string) => {
    const normalized = normalizeSearch(value);
    return tokens.every((token) => normalized.includes(token));
  };
  const out: SearchResult[] = [];
  const seen = new Set<string>();
  const articleScopes = ['rss', 'telegram', 'youtube', 'saved'] as const;
  for (const kind of articleScopes) {
    if (scope !== 'all' && scope !== kind) continue;
    for (const article of data[kind]) {
      const identity = article.link || article.articleKey;
      if (seen.has(identity)) continue;
      if (!matches([article.title, article.excerpt, article.sourceName, article.category, article.author, ...(article.paragraphs ?? [])].join(' '))) continue;
      seen.add(identity);
      out.push({ kind, article, title: article.title, subtitle: article.sourceName, key: kind + ':' + article.articleKey });
    }
  }
  return out;
}
