import {stripFeedUrlFragment,canonicalFeedEndpoint,feedEndpointKey} from './feedUrl.ts';
import type { FeedFetchStatus, FeedSource } from '../types/feed.ts';
import { isYouTubeFeed, isYouTubeUrl } from './youtube.ts';

export type FeedEdit = { name: string; url: string };
type EditError = { ok: false; error: string };
export type PreparedFeedEdit = EditError | { ok: true; feed: FeedSource; urlChanged: boolean; changed: boolean };
export type FeedEditResult = EditError | { ok: true; urlChanged: boolean; changed: boolean };

/** Validate the same HTTP(S) URL shape accepted by the native fetcher. A real feed
 * lookup still enforces the transport's DNS, redirect and response safety limits. */
export function normalizeEditableFeedUrl(raw: string): string {
  const trimmed = stripFeedUrlFragment(raw);
  if (!trimmed || trimmed.length > 1000 || /[\s\\]/.test(trimmed)) throw new Error('Inserisci un indirizzo RSS valido (massimo 1000 caratteri).');
  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(trimmed);
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) throw new Error('Usa un indirizzo HTTP o HTTPS valido.');
  let url: URL;
  try { url = new URL(hasScheme ? trimmed : `https://${trimmed}`); }
  catch { throw new Error('Indirizzo RSS non valido.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname || (url.port && !['80','443'].includes(url.port))) {
    throw new Error('Usa un indirizzo HTTP o HTTPS senza credenziali e con porta standard.');
  }
  url.hash = '';
  if (url.href.length > 1000) throw new Error('Indirizzo RSS troppo lungo.');
  return canonicalFeedEndpoint(url.href);
}

function duplicateKey(raw: string): string {
  try { return feedEndpointKey(normalizeEditableFeedUrl(raw)); } catch { return feedEndpointKey(raw); }
}

/** Recheck the latest collection on commit, not only the snapshot used by the form.
 * Do not change identity, order, enabled state, categories, favourites or metadata. */
export function prepareFeedEdit(feeds: readonly FeedSource[], original: FeedSource, input: FeedEdit): PreparedFeedEdit {
  const current = feeds.find(feed => feed.id === original.id);
  if (!current) return { ok:false, error:'La fonte non è più presente.' };
  if (current.url !== original.url || current.name !== original.name) return { ok:false, error:'La fonte è stata modificata nel frattempo. Chiudi e riapri la modifica.' };
  const name = input.name.trim();
  if (!name || name.length > 120) return { ok:false, error:'Inserisci un nome da 1 a 120 caratteri.' };
  if(input.url.trim()===current.url.trim()) {
    const url=canonicalFeedEndpoint(current.url);
    const changed=name!==current.name||url!==current.url;
    return {ok:true,feed:changed?{...current,name,url}:current,urlChanged:false,changed};
  }
  let normalized: string;
  try { normalized = normalizeEditableFeedUrl(input.url); }
  catch (error) { return { ok:false, error:error instanceof Error && error.message !== 'Invalid URL' ? error.message : 'Indirizzo RSS non valido.' }; }
  let oldNormalized: string;
  try { oldNormalized = normalizeEditableFeedUrl(current.url); } catch { oldNormalized = current.url; }
  const urlChanged = normalized !== oldNormalized;
  if (urlChanged && feeds.some(feed => feed.id !== current.id && duplicateKey(feed.url) === duplicateKey(normalized))) {
    return { ok:false, error:'Questo indirizzo è già presente tra le tue fonti.' };
  }
  if (urlChanged && isYouTubeFeed(current) !== isYouTubeUrl(normalized)) {
    return { ok:false, error:'Mantieni lo stesso tipo di fonte (RSS o YouTube).'};
  }
  const savedUrl=urlChanged?normalized:canonicalFeedEndpoint(current.url);
  const changed = savedUrl!==current.url || name !== current.name;
  return { ok:true, feed:changed ? {...current, name, url:savedUrl} : current, urlChanged, changed };
}

export function applyFeedEdit(feeds: FeedSource[], original: FeedSource, input: FeedEdit): FeedEditResult & { feeds: FeedSource[] } {
  const prepared = prepareFeedEdit(feeds,original,input);
  if (!prepared.ok) return {...prepared,feeds};
  return {ok:true, changed:prepared.changed, urlChanged:prepared.urlChanged, feeds:prepared.changed ? feeds.map(feed=>feed.id===original.id?prepared.feed:feed) : feeds};
}

/** No validation request for a rename; refuse new endpoints unless they actually
 * parse as a valid feed. Empty but valid feeds are allowed. */
export async function verifyFeedEdit(prepared: PreparedFeedEdit, fetchFeed: (feed: FeedSource, signal: AbortSignal) => Promise<{feedStatuses: FeedFetchStatus[]}>, signal: AbortSignal): Promise<FeedEditResult> {
  if (!prepared.ok) return prepared;
  if (signal.aborted) throw new DOMException('Annullato','AbortError');
  if (prepared.urlChanged) {
    const result = await fetchFeed(prepared.feed,signal);
    if (signal.aborted) throw new DOMException('Annullato','AbortError');
    const status = result.feedStatuses?.find(item=>item.feedId===prepared.feed.id);
    if (!status?.ok) return {ok:false,error:status?.error || 'Non è stato possibile verificare il nuovo feed.'};
  }
  return {ok:true,changed:prepared.changed,urlChanged:prepared.urlChanged};
}
