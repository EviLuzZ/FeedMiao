import type { Article } from '../types/feed';

export function selectDigestArticles(
  articles: readonly Article[],
  readKeys: ReadonlySet<string>,
  now = Date.now(),
): Article[] {
  const seen = new Set<string>();
  return [...articles]
    .filter((a) => {
      const published = Date.parse(a.publishedAt);
      return !readKeys.has(a.articleKey) && Number.isFinite(published) &&
        published >= now - 24 * 60 * 60 * 1000 && published <= now + 5 * 60 * 1000;
    })
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .filter((a) => {
      const key = a.link || a.articleKey;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
