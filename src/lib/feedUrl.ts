/** HTTP fragments are client-side navigation markers, not RSS endpoints.
 * Preserve path case, query parameters, and escaped %23 characters verbatim.
 * Deliberately do not use this for article links or reader navigation. */
export function stripFeedUrlFragment(raw: string): string {
  const clean = raw.trim();
  const hash = clean.indexOf('#');
  return hash < 0 ? clean : clean.slice(0, hash).trim();
}

export function feedEndpointKey(raw: string): string {
  return stripFeedUrlFragment(raw).toLowerCase();
}

/** Preserve IDs, categories, favourites and all other source metadata. */
export function withoutFeedFragment<T extends { url: string }>(source: T): T {
  const url = stripFeedUrlFragment(source.url);
  return url === source.url ? source : {...source, url};
}
