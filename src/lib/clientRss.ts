import {normalizeLinkedText,validatedArticleLinks,type TextSegment} from './readerLinks';
import {imageKey} from './readerImages';
import {stripFeedUrlFragment,canonicalFeedEndpoint,withoutFeedFragment,tryFeedSlash,InvalidRssEndpoint} from './feedUrl';
import { assertNetworkOnline, isNetworkOnline } from './networkAvailability';
import {collectCoverCandidates,jsonLdCoverValues,automaticCoverBudget,MAX_COVER_CANDIDATES} from './coverRecovery';
import { CoverMetadataResolver, type CoverLookupResult } from './coverMetadata';
import { imageFailureCache } from './imageFailureCache';
import { diagnosticFetch, measureNativeRequest, countForcedCacheBypass, countConditionalReuse, recordCoverOutcome } from './diagnosticCounters';
import {
  isSafeHttpUrl,
  parseFeedDateToIso,
  sortArticlesByDateDesc,
  type Article,
  type ArticleBlock,
  type DiscoveredFeed,
  type FeedFetchStatus,
  type FeedSource,
  type FullArticleContent,
} from '../types/feed';
import { API_BASE_URL, apiUrl } from './api';
import { ResourceCache, SharedRequests } from './resourceBudget';
import {RequestBackoff,RequestFailure,annotateRetry,retryAtForError} from './requestBackoff';

interface NativeFetchResponse {
  ok: boolean;
  status?: number;
  retryAfter?: string;
  etag?: string;
  lastModified?: string;
  notModified?: boolean;
  finalUrl?: string;
  contentType?: string;
  text?: string;
  error?: string;
}

/** Validate the runtime bridge contract before treating a response as successful. */
function checkedNativeResponse(value: unknown): NativeFetchResponse {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {ok:false,error:'Risposta non valida dal dispositivo.'};
  }
  const res=value as NativeFetchResponse;
  if (typeof res.ok!=='boolean' ||
      (res.notModified!==undefined && typeof res.notModified!=='boolean') ||
      (res.ok && res.notModified!==true && typeof res.text!=='string') ||
      (res.ok && res.status!==undefined && (typeof res.status!=='number' || !Number.isInteger(res.status) || res.status>=400))) {
    return {ok:false,error:'Risposta non valida dal dispositivo.'};
  }
  const str=(v:unknown)=>typeof v==='string'?v:undefined;
  return {ok:res.ok,status:typeof res.status==='number'&&Number.isInteger(res.status)?res.status:undefined,
    notModified:res.notModified===true,text:str(res.text),finalUrl:str(res.finalUrl),
    contentType:str(res.contentType),etag:str(res.etag),lastModified:str(res.lastModified),
    retryAfter:str(res.retryAfter),error:str(res.error)};
}

interface SfogliaNativeGlobal {
  SfogliaNative?: {
    syncSystemBars?: (hex: string, dark: boolean) => void;
    fetchUrl?: (reqId: string, url: string, acceptHeader: string) => void;
    fetchUrlConditional?: (reqId:string,url:string,acceptHeader:string,etag:string,lastModified:string)=>void;
    syncWidgetData?: (articlesJson: string, feedsJson: string) => void;
    clearWidgetArchive?: () => boolean;
    setWidgetTextSize?: (sizeId: string) => void;
    syncWidgetPalette?: (paletteJson: string) => void;
    syncWidgetConfig?: (configJson: string) => void;
    syncWidgetArticleState?: (readLinksJson: string, savedLinksJson: string) => void;
    consumePendingWidgetAction?: () => string;
    consumePendingWidgetMutations?: () => string;
    requestPinWidget?: () => boolean;
    shareBackupFile?: (filename: string, jsonContent: string) => boolean;
    shareArticle?: (title: string, url: string) => boolean;
  };
  __sfogliaNativeCallback?: (reqId: string, payloadJson: string) => void;
}

interface BatchFeedResponse {
  articles: Article[];
  feedStatuses: FeedFetchStatus[];
  fetchedAt: string;
}

const pendingNativeRequests = new Map<
  string,
  {
    resolve: (res: NativeFetchResponse) => void;
    timer: ReturnType<typeof setTimeout>;
  }
>();

type NativeText = {text:string; finalUrl:string; contentType:string; etag?:string; lastModified?:string; notModified?:boolean};
type FeedCacheEntry={articles:Article[];validatedAt:number;etag?:string;lastModified?:string;endpoint?:string};
const nativeBackoff = new RequestBackoff();
const feedParseBackoff = new RequestBackoff();
const webBatchBackoff = new RequestBackoff();
const nativeRequests = new SharedRequests<NativeText>(3, false, true);
const batchRequests = new SharedRequests<BatchFeedResponse>(2, true, true);
const articleRequests = new SharedRequests<FullArticleContent>(2, true, true);
const localFeedCache = new ResourceCache<FeedCacheEntry>(40, 3 * 1024 * 1024);
const localArticleCache = new ResourceCache<FullArticleContent>(24, 2 * 1024 * 1024);
const LOCAL_CACHE_TTL_MS = 3 * 60 * 1000;
const FEED_VALIDATOR_TTL_MS=30*60*1000;
const LOCAL_ARTICLE_TTL_MS = 15 * 60 * 1000;
const NATIVE_FETCH_TIMEOUT_MS = 20_000;
const HTML_ACCEPT = 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5';
let cacheGeneration = 0;

function articleWeight(articles: readonly Article[]) {
  return articles.reduce((sum,a)=>sum+512+2*(a.title.length+a.excerpt.length+a.link.length+(a.imageUrl||'').length+a.paragraphs.reduce((n,p)=>n+p.length,0)),0);
}

let nativeReqCounter = 0;

function ensureNativeCallbackInstalled() {
  if (typeof window === 'undefined') return;
  const win = window as unknown as SfogliaNativeGlobal;
  if (win.__sfogliaNativeCallback) return;

  win.__sfogliaNativeCallback = (reqId: string, payloadJson: string) => {
    const entry = pendingNativeRequests.get(reqId);
    if (!entry) return;
    pendingNativeRequests.delete(reqId);
    clearTimeout(entry.timer);
    try {
      const parsed = checkedNativeResponse(JSON.parse(payloadJson));
      entry.resolve(parsed);
    } catch {
      entry.resolve({
        ok: false,
        error: 'Risposta non valida dal dispositivo.',
      });
    }
  };
}

export function hasNativeAndroidFetcher(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.FeedMiaoDesktop?.fetchUrl === 'function') return true;
  const win = window as unknown as SfogliaNativeGlobal;
  return typeof win.SfogliaNative?.fetchUrl === 'function';
}

export function nativeFetchText(url: string, acceptHeader: string, signal?:AbortSignal,validators?:Pick<FeedCacheEntry,'etag'|'lastModified'>):Promise<NativeText> {
  const key=JSON.stringify([url.trim(),acceptHeader]);
  const requestKey=JSON.stringify([key,validators?.etag||'',validators?.lastModified||'']);
  return nativeRequests.run(requestKey,async()=>{
    assertNetworkOnline();
    nativeBackoff.assertReady(key);
    try{
      const response=await measureNativeRequest(()=>performNativeFetchText(url,acceptHeader,validators));
      nativeBackoff.success(key);
      return response;
    }catch(error){throw annotateRetry(error,nativeBackoff.failure(key,error));}
  },signal);
}
function performNativeFetchText(url:string,acceptHeader:string,validators?:Pick<FeedCacheEntry,'etag'|'lastModified'>):Promise<NativeText> {
  if (typeof window !== 'undefined' && typeof window.FeedMiaoDesktop?.fetchUrl === 'function') {
    return window.FeedMiaoDesktop.fetchUrl(url, acceptHeader).then((raw) => {
      const res = checkedNativeResponse(raw);
      if (!res.ok || typeof res.text !== 'string') {
        throw new RequestFailure(res?.status&&res.status>=400?'HTTP '+res.status:res?.error || 'Impossibile caricare il sito.',res?.status,res?.retryAfter);
      }
      return {
        text: res.text,
        finalUrl: res.finalUrl || url,
        contentType: res.contentType || '',
      };
    });
  }

  return new Promise((resolve, reject) => {
    const win = window as unknown as SfogliaNativeGlobal;
    const bridge = win.SfogliaNative;
    if (!bridge || typeof bridge.fetchUrl !== 'function') {
      reject(new Error('Bridge nativo Android non disponibile.'));
      return;
    }

    ensureNativeCallbackInstalled();
    const reqId = `r_${Date.now().toString(36)}_${++nativeReqCounter}`;
    const timer = setTimeout(() => {
      pendingNativeRequests.delete(reqId);
      reject(new Error('Tempo scaduto durante il caricamento del sito.'));
    }, NATIVE_FETCH_TIMEOUT_MS);

    pendingNativeRequests.set(reqId, {
      timer,
      resolve: (res) => {
        if (!res.ok || (!res.notModified && typeof res.text !== 'string')) {
          reject(new RequestFailure(res.status&&res.status>=400?'HTTP '+res.status:res.error || 'Impossibile caricare il sito.',res.status,res.retryAfter));
          return;
        }
        resolve({
          text: res.text || '',
          finalUrl: res.finalUrl || url,
          contentType: res.contentType || '',
          notModified:res.notModified===true,etag:res.etag,lastModified:res.lastModified,
        });
      },
    });

    try {
      if(bridge.fetchUrlConditional && (validators?.etag||validators?.lastModified))
        bridge.fetchUrlConditional(reqId,url,acceptHeader,validators.etag||'',validators.lastModified||'');
      else bridge.fetchUrl(reqId, url, acceptHeader);
    } catch (err) {
      pendingNativeRequests.delete(reqId);
      clearTimeout(timer);
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      reject(new Error(`Errore durante la chiamata di rete nativa.${detail}`));
    }
  });
}

function sanitizeHttpUrl(raw?: string | null, baseUrl?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const resolved = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return '';
    return resolved.toString();
  } catch {
    return '';
  }
}

function buildFaviconUrl(siteUrl: string): string {
  try {
    const parsed = new URL(siteUrl);
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=64`;
  } catch {
    return '';
  }
}

function hashKey(input: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `a_${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

function looksLikeFeedXml(text: string, contentType: string): boolean {
  const lowerCt = contentType.toLowerCase();
  if (lowerCt.includes('rss') || lowerCt.includes('atom') || lowerCt.includes('xml')) {
    return true;
  }
  const head = text.slice(0, 600).trim().toLowerCase();
  return (
    head.includes('<rss') ||
    head.includes('<feed') ||
    head.includes('<rdf:rdf') ||
    head.startsWith('<?xml')
  );
}

function getElementsByLocalName(parent: Element | Document, localName: string): Element[] {
  const target = localName.toLowerCase();
  const out: Element[] = [];
  const all = parent.getElementsByTagName('*');
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    const name = (el.localName || el.tagName || '').toLowerCase();
    const shortName = name.includes(':') ? name.split(':').pop() || name : name;
    if (shortName === target || name === target) {
      out.push(el);
    }
  }
  return out;
}

function getDirectChildText(parent: Element, names: string[]): string {
  const lowered = new Set(names.map((n) => n.toLowerCase()));
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    const tag = (child.tagName || '').toLowerCase();
    const local = (child.localName || tag).toLowerCase();
    if (lowered.has(tag) || lowered.has(local)) {
      const txt = (child.textContent || '').trim();
      if (txt) return txt;
    }
  }
  return '';
}

function extractFeedItemDateIso(item: Element): string {
  const priorityGroups = [
    ['pubdate'],
    ['published'],
    ['dc:date'],
    ['updated'],
    ['date'],
  ];
  for (const group of priorityGroups) {
    const raw = getDirectChildText(item, group);
    if (!raw) continue;
    const iso = parseFeedDateToIso(raw);
    if (iso) return iso;
  }
  return '';
}

function extractAtomLink(entry: Element, baseUrl: string): string {
  const links = getElementsByLocalName(entry, 'link');
  let fallback = '';
  for (const linkEl of links) {
    const href = linkEl.getAttribute('href');
    const rel = (linkEl.getAttribute('rel') || 'alternate').toLowerCase();
    if (href) {
      const safe = sanitizeHttpUrl(href, baseUrl);
      if (!safe) continue;
      if (rel === 'alternate') return safe;
      if (!fallback) fallback = safe;
    } else if (linkEl.textContent) {
      const safe = sanitizeHttpUrl(linkEl.textContent, baseUrl);
      if (safe && !fallback) fallback = safe;
    }
  }
  return fallback;
}

function isPlaceholderOrTrackingImage(url: string): boolean {
  if (!url) return true;
  const lower = url.toLowerCase();
  if (lower.startsWith('data:') || lower.startsWith('blob:')) return true;
  return (
    lower.includes('pixel') ||
    lower.includes('tracker') ||
    lower.includes('spacer') ||
    lower.includes('1x1') ||
    lower.includes('blank.gif') ||
    lower.includes('transparent.png') ||
    lower.includes('gravatar.com/avatar') ||
    lower.includes('feeds.feedburner.com/~r/') ||
    lower.endsWith('.svg') ||
    lower.includes('.svg?')
  );
}

function pickBestImageFromSrcset(srcset: string | null | undefined, baseUrl: string): string {
  if (!srcset) return '';
  const candidates: Array<{ url: string; score: number }> = [];
  for (const part of srcset.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const tokens = trimmed.split(/\s+/);
    const rawUrl = tokens[0];
    const safe = sanitizeHttpUrl(rawUrl, baseUrl);
    if (!safe || isPlaceholderOrTrackingImage(safe)) continue;
    const descriptor = tokens[1] || '';
    const wMatch = descriptor.match(/^(\d+)w$/i);
    const xMatch = descriptor.match(/^(\d+(?:\.\d+)?)x$/i);
    const score = wMatch
      ? Number.parseInt(wMatch[1], 10)
      : xMatch
        ? Number.parseFloat(xMatch[1]) * 1000
        : 0;
    candidates.push({ url: safe, score });
  }
  if (candidates.length === 0) return '';
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].url;
}

function extractFirstImageFromHtmlDoc(htmlDoc: Document, baseUrl: string): string {
  // Prefer explicit high-res images inside <picture><source>
  for (const source of Array.from(htmlDoc.querySelectorAll('picture source'))) {
    const fromSet =
      pickBestImageFromSrcset(source.getAttribute('data-srcset'), baseUrl) ||
      pickBestImageFromSrcset(source.getAttribute('srcset'), baseUrl);
    if (fromSet) return fromSet;
  }

  for (const img of Array.from(htmlDoc.querySelectorAll('img'))) {
    const widthAttr = Number(img.getAttribute('width') || 0);
    const heightAttr = Number(img.getAttribute('height') || 0);
    if ((widthAttr > 0 && widthAttr < 60) || (heightAttr > 0 && heightAttr < 60)) {
      continue;
    }

    const attrCandidates = [
      img.getAttribute('data-src'),
      img.getAttribute('data-lazy-src'),
      img.getAttribute('data-original'),
      img.getAttribute('data-hi-res-src'),
      img.getAttribute('data-url'),
      img.getAttribute('data-original-src'),
      pickBestImageFromSrcset(img.getAttribute('data-srcset') || img.getAttribute('data-lazy-srcset') || img.getAttribute('srcset'), baseUrl),
      img.getAttribute('src'),
    ];
    for (const raw of attrCandidates) {
      const candidate = sanitizeHttpUrl(raw, baseUrl);
      if (candidate && !isPlaceholderOrTrackingImage(candidate)) {
        return candidate;
      }
    }

    const fromSet =
      pickBestImageFromSrcset(img.getAttribute('data-srcset'), baseUrl) ||
      pickBestImageFromSrcset(img.getAttribute('data-lazy-srcset'), baseUrl) ||
      pickBestImageFromSrcset(img.getAttribute('srcset'), baseUrl);
    if (fromSet) return fromSet;
  }

  return '';
}

function extractImageAndContent(
  entry: Element,
  htmlCandidates: string[],
  baseUrl: string
): { excerpt: string; paragraphs: string[]; blocks: ArticleBlock[]; readMinutes: number; imageUrl: string } {
  let imageUrl = '';

  // 1. media:content / media:thumbnail (including inside media:group)
  const mediaNodes = [
    ...getElementsByLocalName(entry, 'content'),
    ...getElementsByLocalName(entry, 'thumbnail'),
    ...getElementsByLocalName(entry, 'featuredVisual'),
  ];
  let bestMediaScore = -1;
  for (const node of mediaNodes) {
    const tag = (node.tagName || '').toLowerCase();
    const isMediaLike =
      tag.includes('media') ||
      tag === 'thumbnail' ||
      tag.includes('featuredvisual');
    const url = node.getAttribute('url') || node.getAttribute('href');
    const type = (node.getAttribute('type') || '').toLowerCase();
    const medium = (node.getAttribute('medium') || '').toLowerCase();
    if (!url || (!isMediaLike && !type.startsWith('image/')) || (medium && medium !== 'image' && !type.startsWith('image/'))) continue;
    if (
      type &&
      !type.startsWith('image/') &&
      medium !== 'image' &&
      !tag.includes('thumbnail')
    ) {
      continue;
    }
    const safe = sanitizeHttpUrl(url, baseUrl);
    if (!safe || isPlaceholderOrTrackingImage(safe)) continue;
    const w = Number(node.getAttribute('width') || 0);
    const score = Number.isFinite(w) && w > 0 ? w : 1;
    if (!imageUrl || score > bestMediaScore) {
      imageUrl = safe;
      bestMediaScore = score;
    }
  }

  // 2. enclosure & Atom <link rel="enclosure">
  if (!imageUrl) {
    const enclosures = [
      ...getElementsByLocalName(entry, 'enclosure'),
      ...getElementsByLocalName(entry, 'link').filter(
        (el) => (el.getAttribute('rel') || '').toLowerCase() === 'enclosure'
      ),
    ];
    for (const enc of enclosures) {
      const url = enc.getAttribute('url') || enc.getAttribute('href');
      const type = (enc.getAttribute('type') || '').toLowerCase();
      if (
        url &&
        (!type || type.startsWith('image/') || /\.(jpe?g|png|webp|avif|gif)(\?|$)/i.test(url))
      ) {
        const safe = sanitizeHttpUrl(url, baseUrl);
        if (safe && !isPlaceholderOrTrackingImage(safe)) {
          imageUrl = safe;
          break;
        }
      }
    }
  }

  // 3. itunes:image or <image><url>
  if (!imageUrl) {
    for (const imgNode of getElementsByLocalName(entry, 'image')) {
      const href = imgNode.getAttribute('href');
      const urlChild = getDirectChildText(imgNode, ['url']);
      const raw = href || urlChild || imgNode.textContent || '';
      const safe = sanitizeHttpUrl(raw, baseUrl);
      if (safe && !isPlaceholderOrTrackingImage(safe)) {
        imageUrl = safe;
        break;
      }
    }
  }

  // 4. Parse HTML snippets safely inside detached DOMParser (check ALL snippets for image)
  const domParser = new DOMParser();
  const nonEmptyHtml = htmlCandidates.filter((s) => s && s.trim().length > 0);
  const parsedDocs = nonEmptyHtml.map((snippet) =>
    domParser.parseFromString(snippet, 'text/html')
  );

  if (!imageUrl) {
    for (const htmlDoc of parsedDocs) {
      const found = extractFirstImageFromHtmlDoc(htmlDoc, baseUrl);
      if (found) {
        imageUrl = found;
        break;
      }
    }
  }

  const blocks: ArticleBlock[] = [];
  const seenImages = new Set<string>();

  const pushImageEl = (imgEl: Element, caption?: string) => {
    if (blocks.length >= 160) return;
    const rawCandidates = [
      imgEl.getAttribute('data-src'),
      imgEl.getAttribute('data-lazy-src'),
      imgEl.getAttribute('data-original'),
      imgEl.getAttribute('data-actualsrc'),
      imgEl.getAttribute('src'),
    ];
    const widthAttr = Number(imgEl.getAttribute('width') || 0);
    const heightAttr = Number(imgEl.getAttribute('height') || 0);
    if ((widthAttr > 0 && widthAttr < 80) || (heightAttr > 0 && heightAttr < 60)) return;
    for (const raw of rawCandidates) {
      const safeSrc = sanitizeHttpUrl(raw, baseUrl);
      if (safeSrc && !isPlaceholderOrTrackingImage(safeSrc) && !seenImages.has(safeSrc)) {
        seenImages.add(safeSrc);
        const alt = (imgEl.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 200);
        const cleanCaption = caption ? caption.replace(/\s+/g, ' ').trim().slice(0, 260) : '';
        blocks.push({
          type: 'image',
          src: safeSrc,
          alt,
          ...(cleanCaption ? { caption: cleanCaption } : {}),
        });
        return;
      }
    }
  };

  const primaryDoc = parsedDocs[0];
  if (primaryDoc?.body) {
    primaryDoc
      .querySelectorAll('script, style, iframe, noscript, svg, form, button')
      .forEach((el) => el.remove());

    const collectInline = (node: Node, segments: TextSegment[], href?: string) => {
      if (node.nodeType === 3) {
        segments.push({ text: node.textContent || '', href });
        return;
      }
      if (node.nodeType !== 1) return;
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'img') return;
      if (tag === 'br') {
        segments.push({ text: ' ', href });
        return;
      }
      const nextHref =
        tag === 'a' ? sanitizeHttpUrl(el.getAttribute('href'), baseUrl) || undefined : href;
      for (const child of Array.from(el.childNodes)) collectInline(child, segments, nextHref);
    };

    const linkedText = (node: Node, limit: number) => {
      const segments: TextSegment[] = [];
      collectInline(node, segments);
      return normalizeLinkedText(segments, limit);
    };

    const BLOCK_TAGS = new Set([
      'p', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'ul', 'ol',
      'figure', 'picture', 'div', 'section', 'article', 'main', 'hr',
    ]);

    const flushInline = (segments: TextSegment[]) => {
      if (!segments.length || blocks.length >= 160) {
        segments.length = 0;
        return;
      }
      const linked = normalizeLinkedText(segments, 4000);
      segments.length = 0;
      if (!linked.text) return;
      const prev = blocks[blocks.length - 1];
      if (prev && prev.type === 'paragraph' && prev.text === linked.text) return;
      blocks.push(
        linked.links.length
          ? { type: 'paragraph', text: linked.text, links: linked.links }
          : { type: 'paragraph', text: linked.text }
      );
    };

    const walkDom = (container: Node) => {
      const pendingInline: TextSegment[] = [];
      let prevWasBr = false;

      for (const child of Array.from(container.childNodes)) {
        if (blocks.length >= 160) break;

        if (child.nodeType === 3) {
          const raw = child.textContent || '';
          if (raw.trim()) prevWasBr = false;
          pendingInline.push({ text: raw });
          continue;
        }
        if (child.nodeType !== 1) continue;
        const el = child as Element;
        const tag = el.tagName.toLowerCase();

        if (tag === 'br') {
          if (prevWasBr) {
            flushInline(pendingInline);
            prevWasBr = false;
          } else {
            pendingInline.push({ text: ' ' });
            prevWasBr = true;
          }
          continue;
        }

        prevWasBr = false;

        if (tag === 'img') {
          flushInline(pendingInline);
          pushImageEl(el);
          continue;
        }

        if (!BLOCK_TAGS.has(tag)) {
          const nestedImgs = Array.from(el.querySelectorAll('img'));
          if (nestedImgs.length > 0 && !(el.textContent || '').trim()) {
            flushInline(pendingInline);
            for (const imgEl of nestedImgs) pushImageEl(imgEl);
            continue;
          }
          collectInline(el, pendingInline);
          continue;
        }

        flushInline(pendingInline);
        if (tag === 'hr') continue;

        if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4') {
          const linked = linkedText(el, 240);
          if (linked.text) {
            const prev = blocks[blocks.length - 1];
            if (!(prev && prev.type === 'heading' && prev.text === linked.text)) {
              blocks.push(
                linked.links.length
                  ? { type: 'heading', text: linked.text, links: linked.links }
                  : { type: 'heading', text: linked.text }
              );
            }
          }
          continue;
        }

        if (tag === 'blockquote') {
          const linked = linkedText(el, 2000);
          if (linked.text) {
            blocks.push(
              linked.links.length
                ? { type: 'quote', text: linked.text, links: linked.links }
                : { type: 'quote', text: linked.text }
            );
          }
          continue;
        }

        if (tag === 'ul' || tag === 'ol') {
          const items: string[] = [];
          const itemLinks: import('../types/feed').ArticleLink[][] = [];
          let hasLinks = false;
          for (const li of Array.from(el.children)) {
            if (li.tagName.toLowerCase() !== 'li' || items.length >= 40) continue;
            const parsedLi = linkedText(li, 800);
            if (parsedLi.text) {
              if (parsedLi.links.length) hasLinks = true;
              items.push(parsedLi.text);
              itemLinks.push(parsedLi.links);
            }
          }
          if (items.length) {
            blocks.push(hasLinks ? { type: 'list', items, itemLinks } : { type: 'list', items });
          }
          continue;
        }

        if (tag === 'figure' || tag === 'picture') {
          const caption = tag === 'figure' ? el.querySelector('figcaption')?.textContent || '' : '';
          for (const imgEl of Array.from(el.querySelectorAll('img'))) pushImageEl(imgEl, caption);
          continue;
        }

        if (tag === 'p') {
          const linked = linkedText(el, 4000);
          for (const imgEl of Array.from(el.querySelectorAll('img'))) pushImageEl(imgEl);
          if (linked.text) {
            const prev = blocks[blocks.length - 1];
            if (!(prev && prev.type === 'paragraph' && prev.text === linked.text)) {
              blocks.push(
                linked.links.length
                  ? { type: 'paragraph', text: linked.text, links: linked.links }
                  : { type: 'paragraph', text: linked.text }
              );
            }
          }
          continue;
        }

        walkDom(el);
      }

      flushInline(pendingInline);
    };

    walkDom(primaryDoc.body);
  }

  const paragraphs: string[] = [];
  for (const b of blocks) {
    if (paragraphs.length >= 120) break;
    if (b.type === 'list') {
      for (const li of b.items) {
        if (paragraphs.length >= 120) break;
        if (li) paragraphs.push(li);
      }
    } else if (b.type === 'paragraph' || b.type === 'quote' || b.type === 'heading') {
      paragraphs.push(b.text);
    }
  }

  const fullText = paragraphs.join(' ');
  const firstProse =
    blocks.find((b) => b.type === 'paragraph' || b.type === 'quote')?.text ||
    paragraphs[0] ||
    '';
  const excerpt =
    firstProse.length > 220
      ? `${firstProse.slice(0, 217).trimEnd()}…`
      : firstProse;

  const wordCount = fullText.split(/\s+/).filter(Boolean).length;
  const readMinutes = Math.max(1, Math.min(45, Math.ceil(wordCount / 190)));

  return { excerpt, paragraphs, blocks, readMinutes, imageUrl };
}

function parseFeedXml(
  xmlText: string,
  finalUrl: string,
  meta: {
    feedId: string;
    sourceName: string;
    siteUrl: string;
    category: string;
    faviconUrl: string;
  }
): {
  articles: Article[];
  siteTitle: string;
  siteUrl: string;
  faviconUrl: string;
  description: string;
} {
  const parser = new DOMParser();
  let doc = parser.parseFromString(xmlText, 'text/xml');
  if (doc.querySelector('parsererror')) {
    const cleanedXml = xmlText.replace(
      /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g,
      '&amp;'
    );
    doc = parser.parseFromString(cleanedXml, 'text/xml');
  }
  if (doc.querySelector('parsererror')) {
    throw new Error('Il feed RSS non contiene XML valido.');
  }

  const rootTag = (doc.documentElement?.localName || doc.documentElement?.tagName || '').toLowerCase();
  if (!['feed', 'rss', 'rdf'].includes(rootTag)) throw new Error('Il documento non è un feed RSS/Atom valido.');
  const isAtom = rootTag === 'feed';

  const channel = isAtom
    ? doc.documentElement
    : doc.querySelector('channel') || doc.documentElement;

  const parsedFeedTitle = getDirectChildText(channel, ['title']);
  const parsedFeedDescription = getDirectChildText(channel, ['description', 'subtitle']);
  const parsedFeedLink = isAtom
    ? extractAtomLink(channel, finalUrl)
    : sanitizeHttpUrl(getDirectChildText(channel, ['link']), finalUrl);

  const fallbackOrigin = (() => {
    try {
      return new URL(finalUrl).origin;
    } catch {
      return '';
    }
  })();

  const resolvedSiteUrl =
    sanitizeHttpUrl(meta.siteUrl) || parsedFeedLink || fallbackOrigin;
  const resolvedFavicon = meta.faviconUrl || buildFaviconUrl(resolvedSiteUrl);
  const resolvedTitle = (
    meta.sourceName ||
    parsedFeedTitle ||
    (resolvedSiteUrl ? new URL(resolvedSiteUrl).hostname.replace(/^www\./, '') : 'Sito')
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

  const rawItems = isAtom
    ? getElementsByLocalName(doc, 'entry').slice(0, 80)
    : getElementsByLocalName(doc, 'item').slice(0, 80);

  const articles: Article[] = [];

  for (const item of rawItems) {
    const title = getDirectChildText(item, ['title']).replace(/\s+/g, ' ').trim().slice(0, 300);
    const link = isAtom
      ? extractAtomLink(item, resolvedSiteUrl || finalUrl)
      : sanitizeHttpUrl(
          getDirectChildText(item, ['link', 'guid']),
          resolvedSiteUrl || finalUrl
        );

    if (!title || !link || !isSafeHttpUrl(link)) continue;

    const publishedAt = extractFeedItemDateIso(item);

    const htmlCandidates = [
      getDirectChildText(item, ['content:encoded', 'encoded']),
      getDirectChildText(item, ['content']),
      getDirectChildText(item, ['description', 'summary']),
    ].filter(Boolean);

    const { excerpt, paragraphs, blocks, readMinutes, imageUrl } = extractImageAndContent(
      item,
      htmlCandidates,
      resolvedSiteUrl || finalUrl
    );

    const author = getDirectChildText(item, ['dc:creator', 'creator', 'author'])
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);

    const articleKey = hashKey(`${link.toLowerCase()}::${title.toLowerCase()}`);

    articles.push({
      id: articleKey,
      articleKey,
      feedId: meta.feedId,
      title,
      link,
      sourceName: resolvedTitle,
      sourceUrl: resolvedSiteUrl,
      faviconUrl: resolvedFavicon,
      category: meta.category,
      author,
      publishedAt,
      excerpt,
      paragraphs,
      ...(blocks.length ? { blocks } : {}),
      imageUrl,
      readMinutes,
    });
  }

  const sortedArticles = sortArticlesByDateDesc(articles).slice(0, 60);

  return {
    articles: sortedArticles,
    siteTitle: resolvedTitle,
    siteUrl: resolvedSiteUrl,
    faviconUrl: resolvedFavicon,
    description: parsedFeedDescription.replace(/\s+/g, ' ').trim().slice(0, 220),
  };
}

async function fetchBatchFeedsNatively(
  feeds: Array<Pick<FeedSource, 'id' | 'url' | 'name' | 'siteUrl' | 'category' | 'faviconUrl'>>,
  forceRefresh: boolean, signal?: AbortSignal
): Promise<BatchFeedResponse> {
  const generation = cacheGeneration;
  const results = await Promise.allSettled(
    feeds.slice(0, 30).map(async (f) => {
      // Include metadata affecting parsed links and article ownership in the cache key.
      const cacheKey = JSON.stringify([f.url.trim(),f.id,f.name,f.siteUrl,f.category,f.faviconUrl]);
      if(forceRefresh)countForcedCacheBypass();
      const cached = forceRefresh ? undefined : localFeedCache.get(cacheKey,e=>Date.now()-e.validatedAt<LOCAL_CACHE_TTL_MS);
      if (cached) return {feedId:f.id,articles:cached.articles,validatedAt:cached.validatedAt,fromCache:true};
      const parseKey=f.url.trim();
      feedParseBackoff.assertReady(parseKey);
      const previous=localFeedCache.peek(cacheKey);
      const preferred=previous?.endpoint||f.url;
      let entry:FeedCacheEntry;
      try{
        entry=await tryFeedSlash(preferred,async endpoint=>{
          const response=await nativeFetchText(endpoint,'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',signal,
            previous&&endpoint===preferred?{etag:previous.etag,lastModified:previous.lastModified}:undefined);
          if(signal?.aborted)throw new DOMException('Annullato','AbortError');
          if(response.notModified){
            if(!previous||endpoint!==preferred)throw new InvalidRssEndpoint('HTTP 304 senza contenuti precedenti.');
            countConditionalReuse();return {...previous,validatedAt:Date.now()};
          }
          let parsed:ReturnType<typeof parseFeedXml>;
          try{parsed=parseFeedXml(response.text,response.finalUrl,{feedId:f.id,sourceName:f.name,siteUrl:f.siteUrl,category:f.category,faviconUrl:f.faviconUrl});}
          catch{throw new InvalidRssEndpoint('Il feed RSS non contiene XML valido.');}
          const sameResource=new URL(endpoint).href===new URL(response.finalUrl).href;
          return {articles:parsed.articles,validatedAt:Date.now(),endpoint,etag:sameResource?response.etag:undefined,lastModified:sameResource?response.lastModified:undefined};
        },signal);
      }catch(error){throw annotateRetry(error,feedParseBackoff.failure(parseKey,error));}
      feedParseBackoff.success(parseKey);
      if(generation===cacheGeneration)localFeedCache.set(cacheKey,entry,FEED_VALIDATOR_TTL_MS,articleWeight(entry.articles)+512);
      return {feedId:f.id,articles:entry.articles,validatedAt:entry.validatedAt,fromCache:false};
    })
  );

  const allArticles: Article[] = [];
  const feedStatuses: FeedFetchStatus[] = [];

  results.forEach((result, idx) => {
    const feed = feeds[idx];
    if (result.status === 'fulfilled') {
      allArticles.push(...result.value.articles);
      feedStatuses.push({
        feedId: feed.id,
        ok: true,
        count: result.value.articles.length,
        validatedAt: new Date(result.value.validatedAt).toISOString(),
        fromCache: result.value.fromCache,
      });
    } else {
      const errMsg =
        result.reason instanceof Error
          ? result.reason.message
          : 'Errore caricamento feed.';
      feedStatuses.push({
        feedId: feed.id,
        ok: false,
        count: 0,
        error: errMsg,
        ...(retryAtForError(result.reason) ? {retryAt:retryAtForError(result.reason)} : {}),
      });
    }
  });

  const seen = new Set<string>();
  const deduped = allArticles.filter((a) => {
    if (seen.has(a.articleKey)) return false;
    seen.add(a.articleKey);
    return true;
  });

  const sorted = sortArticlesByDateDesc(deduped);

  return {
    articles: sorted.slice(0, 400),
    feedStatuses,
    fetchedAt: new Date().toISOString(),
  };
}

async function discoverFeedNatively(rawUrl: string): Promise<DiscoveredFeed> {
  const clean = stripFeedUrlFragment(rawUrl);
  const normalized = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;

  const accept='application/rss+xml, application/atom+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.5';
  let original:NativeText|undefined;
  const {text,finalUrl,contentType}=await tryFeedSlash(normalized,async endpoint=>{
    const response=await nativeFetchText(endpoint,accept);
    if(looksLikeFeedXml(response.text,response.contentType))return response;
    original??=response;
    throw new InvalidRssEndpoint('Il documento non è un feed RSS/Atom valido.');
  }).catch(error=>{if(original)return original;throw error;});
  const buildResult = (rawFeedUrl: string, xmlText: string): DiscoveredFeed => {
    const feedUrl = stripFeedUrlFragment(rawFeedUrl);
    const parsed = parseFeedXml(xmlText, feedUrl, {
      feedId: 'discover',
      sourceName: '',
      siteUrl: '',
      category: 'Notizie',
      faviconUrl: '',
    });
    return {
      feedUrl,
      siteUrl: parsed.siteUrl,
      name: parsed.siteTitle,
      description: parsed.description,
      faviconUrl: parsed.faviconUrl,
      sampleCount: parsed.articles.length,
      sampleTitle: parsed.articles[0]?.title || '',
    };
  };

  if (looksLikeFeedXml(text, contentType)) {
    return buildResult(finalUrl, text);
  }

  const htmlDoc = new DOMParser().parseFromString(text, 'text/html');
  const candidates: string[] = [];

  htmlDoc
    .querySelectorAll(
      'link[rel*="alternate"][type*="rss"], link[rel*="alternate"][type*="atom"], link[rel*="alternate"][type*="xml"]'
    )
    .forEach((el) => {
      const href = el.getAttribute('href');
      const safe = stripFeedUrlFragment(sanitizeHttpUrl(href, finalUrl));
      if (safe && !candidates.includes(safe)) {
        candidates.push(safe);
      }
    });

  const origin = new URL(finalUrl).origin;
  for (const suffix of ['/feed', '/rss', '/rss.xml', '/feed.xml', '/atom.xml', '/index.xml']) {
    const fallback = `${origin}${suffix}`;
    if (!candidates.includes(fallback)) {
      candidates.push(fallback);
    }
  }

  try {
    return await Promise.any(
      candidates.slice(0, 7).map(async (candidateUrl) => {
        const res = await nativeFetchText(
          candidateUrl,
          'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5'
        );
        if (!looksLikeFeedXml(res.text, res.contentType)) {
          throw new Error('Non è un feed XML.');
        }
        return buildResult(res.finalUrl, res.text);
      })
    );
  } catch {
    throw new Error(
      'Nessun feed RSS/Atom trovato automaticamente su questo sito. Prova a incollare l’URL diretto del feed (es. /feed o /rss.xml).'
    );
  }
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    throw new Error('NON_JSON_RESPONSE');
  }
  return (await res.json()) as T;
}

export function fetchBatchFeeds(
  feeds: Array<Pick<FeedSource, 'id' | 'url' | 'name' | 'siteUrl' | 'category' | 'faviconUrl'>>,
  forceRefresh: boolean,
  signal?: AbortSignal
): Promise<BatchFeedResponse> {
  const cleanFeeds=feeds.map(withoutFeedFragment);
  const key = JSON.stringify([forceRefresh, cleanFeeds.map(f=>[f.id,f.url,f.name,f.siteUrl,f.category,f.faviconUrl]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
  return batchRequests.run(key, sharedSignal=>fetchBatchFeedsUnshared(cleanFeeds,forceRefresh,sharedSignal),signal);
}
async function fetchBatchFeedsUnshared(
  feeds:Array<Pick<FeedSource,'id'|'url'|'name'|'siteUrl'|'category'|'faviconUrl'>>, forceRefresh:boolean, signal:AbortSignal
):Promise<BatchFeedResponse> {
  // Both server and native transport bound each batch to 30. Process every source
  // in sequential bounded chunks instead of silently omitting sources after 30.
  const articles:Article[]=[];
  const feedStatuses:FeedFetchStatus[]=[];
  const keys=new Set<string>();
  for(let offset=0;offset<feeds.length;offset+=30){
    if(signal.aborted)throw new DOMException('Annullato','AbortError');
    const chunk=feeds.slice(offset,offset+30);
    try{
      const result=await fetchFeedChunk(chunk,forceRefresh,signal);
      if(signal.aborted)throw new DOMException('Annullato','AbortError');
      feedStatuses.push(...result.feedStatuses);
      for(const article of result.articles){
        if(!keys.has(article.articleKey)){keys.add(article.articleKey);articles.push(article);}
      }
      // Preserve the existing overall resource budget on Android and desktop.
      if(articles.length>400){const kept=sortArticlesByDateDesc(articles).slice(0,400);articles.splice(0,articles.length,...kept);keys.clear();for(const article of kept)keys.add(article.articleKey);}
    }catch(error){
      if(signal.aborted)throw error;
      const message=error instanceof Error?error.message:'Errore caricamento feed.';
      feedStatuses.push(...chunk.map(feed=>({feedId:feed.id,ok:false,count:0,error:message,retryAt:retryAtForError(error)})));
    }
  }
  return {articles:sortArticlesByDateDesc(articles).slice(0,400),feedStatuses,fetchedAt:new Date().toISOString()};
}
async function fetchFeedChunk(
  feeds:Array<Pick<FeedSource,'id'|'url'|'name'|'siteUrl'|'category'|'faviconUrl'>>, forceRefresh:boolean, signal:AbortSignal
):Promise<BatchFeedResponse> {
  // On standalone Android APK (no remote API_BASE_URL configured), fetch directly on-device
  if (hasNativeAndroidFetcher() && !API_BASE_URL) {
    return fetchBatchFeedsNatively(feeds, forceRefresh, signal);
  }

  const endpoint=apiUrl('/api/rss/batch');
  assertNetworkOnline();
  webBatchBackoff.assertReady(endpoint);
  try {
    const res = await diagnosticFetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ feeds, forceRefresh }),
    });
    // Do not fall back to another transport on a real HTTP rate limit or outage.
    if (!res.ok) throw new RequestFailure('HTTP '+res.status,res.status,res.headers.get('Retry-After')||undefined);
    const data = await parseJsonOrThrow<BatchFeedResponse & { error?: string }>(res);
    if (!Array.isArray(data.feedStatuses) || !Array.isArray(data.articles)) {
      throw new Error('Risposta JSON RSS non valida.');
    }
    const statuses = new Map(data.feedStatuses.filter(st=>st&&typeof st.feedId==='string'&&typeof st.ok==='boolean').map(st=>[st.feedId,st]));
    const feedStatuses = feeds.map(f=>statuses.get(f.id)??{feedId:f.id,ok:false,count:0,error:'Risposta incompleta del servizio RSS.'});
    const okIds=new Set(feedStatuses.filter(st=>st.ok).map(st=>st.feedId));
    webBatchBackoff.success(endpoint);
    return {
      feedStatuses,
      articles: sortArticlesByDateDesc(data.articles.filter(a=>a&&okIds.has(a.feedId))),
      fetchedAt:data.fetchedAt,
    };
  } catch (err) {
    if (signal.aborted) throw err;
    if (err instanceof Error && err.message === 'NON_JSON_RESPONSE') {
      if (hasNativeAndroidFetcher()) return fetchBatchFeedsNatively(feeds, forceRefresh, signal);
      err=new Error('Impossibile contattare il servizio RSS.');
    }
    throw annotateRetry(err,webBatchBackoff.failure(endpoint,err));
  }
}

export async function discoverFeed(rawUrl: string): Promise<DiscoveredFeed> {
  const cleanUrl=canonicalFeedEndpoint(rawUrl);
  if(!cleanUrl)throw new Error('Inserisci un indirizzo web valido.');
  if (hasNativeAndroidFetcher() && !API_BASE_URL) {
    return discoverFeedNatively(cleanUrl);
  }

  try {
    const res = await diagnosticFetch(apiUrl('/api/rss/discover'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: cleanUrl }),
    });
    const data = await parseJsonOrThrow<DiscoveredFeed & { error?: string }>(res);
    if (!res.ok) {
      throw new Error(data.error || 'Impossibile trovare un feed RSS su questo sito.');
    }
    return {...data,feedUrl:stripFeedUrlFragment(data.feedUrl)};
  } catch (err) {
    if (err instanceof Error && err.message === 'NON_JSON_RESPONSE') {
      if (hasNativeAndroidFetcher()) {
        return discoverFeedNatively(cleanUrl);
      }
      throw new Error(
        'Impossibile analizzare automaticamente il sito. Puoi comunque aggiungerlo manualmente qui sotto.'
      );
    }
    throw err;
  }
}

const CLIENT_NEGATIVE_NODE_RE =
  /\b(cookie|consent|gdpr|newsletter|subscribe|related|correlat|recommended|most-read|mostread|read-also|readalso|recommendation|newsroom|relatednews|correlati|correlate|suggested|suggestion|trending|share|social|comment|sidebar|banner|promo|sponsor|advert|ad-slot|ad-box|ad-container|ads-|paywall|breadcrumb|menu|nav|popup|modal|widget|outbrain|taboola|footer|author-bio|tag-list|tags)\b/i;

const CLIENT_BOILERPLATE_HEADING_RE =
  /^(leggi anche|articoli correlati|potrebbe interessarti|commenti|condividi|iscriviti|newsletter|pubblicit[àa]|related|read more|comments|share|tags|argomenti)$/i;

const CLIENT_BOILERPLATE_TEXT_RE =
  /^(leggi anche\s*:|riproduzione riservata|©|tutti i diritti riservati|condividi su|iscriviti alla newsletter|accetta i cookie)/i;

function isUsefulClientImage(url: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return !(
    lower.includes('pixel') ||
    lower.includes('tracker') ||
    lower.includes('spacer') ||
    lower.includes('1x1') ||
    lower.includes('gravatar.com/avatar') ||
    lower.includes('feeds.feedburner.com/~r/') ||
    lower.endsWith('.svg') ||
    lower.includes('.svg?')
  );
}

export function extractFullArticleFromDom(html: string, finalUrl: string): FullArticleContent {
  const doc = new DOMParser().parseFromString(html, 'text/html');

  // 1. Inspect JSON-LD before stripping scripts
  let ldBody = '';
  let ldAuthor = '';
  let ldImage = '';
  let ldTitle = '';

  const inspectLdNode = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) inspectLdNode(item);
      return;
    }
    const rec = node as Record<string, unknown>;
    if (Array.isArray(rec['@graph'])) inspectLdNode(rec['@graph']);

    const rawType = rec['@type'];
    const types = Array.isArray(rawType)
      ? rawType.map((t) => String(t).toLowerCase())
      : typeof rawType === 'string'
        ? [rawType.toLowerCase()]
        : [];
    const isArticleLike = types.some(
      (t) => t.includes('article') || t.includes('blogposting') || t.includes('report')
    );

    if (isArticleLike || typeof rec.articleBody === 'string') {
      if (typeof rec.articleBody === 'string' && rec.articleBody.trim().length > ldBody.length) {
        ldBody = rec.articleBody.trim();
      }
      if (!ldTitle && typeof rec.headline === 'string') {
        ldTitle = rec.headline.replace(/\s+/g, ' ').trim().slice(0, 300);
      }
      if (!ldAuthor && rec.author) {
        const a = Array.isArray(rec.author) ? rec.author[0] : rec.author;
        if (typeof a === 'string') ldAuthor = a.trim().slice(0, 80);
        else if (a && typeof a === 'object' && typeof (a as Record<string, unknown>).name === 'string') {
          ldAuthor = String((a as Record<string, unknown>).name).trim().slice(0, 80);
        }
      }
      if (!ldImage && rec.image) {
        const img = Array.isArray(rec.image) ? rec.image[0] : rec.image;
        if (typeof img === 'string') ldImage = img;
        else if (img && typeof img === 'object' && typeof (img as Record<string, unknown>).url === 'string') {
          ldImage = String((img as Record<string, unknown>).url);
        }
      }
    }
  };

  doc.querySelectorAll('script[type="application/ld+json"]').forEach((scriptEl) => {
    const raw = (scriptEl.textContent || '').trim();
    if (!raw || raw.length > 200_000) return;
    try {
      inspectLdNode(JSON.parse(raw));
    } catch {
      // Ignore malformed JSON-LD
    }
  });

  const metaTitle =
    doc.querySelector('meta[property="og:title"]')?.getAttribute('content') ||
    doc.querySelector('h1')?.textContent ||
    ldTitle ||
    '';
  const metaAuthor =
    doc.querySelector('meta[name="author"]')?.getAttribute('content') ||
    doc.querySelector('meta[property="article:author"]')?.getAttribute('content') ||
    ldAuthor ||
    '';
  const rawLeadImg =
    doc.querySelector('meta[property="og:image:secure_url"]')?.getAttribute('content') ||
    doc.querySelector('meta[property="og:image"]')?.getAttribute('content') ||
    doc.querySelector('meta[property="og:image:url"]')?.getAttribute('content') ||
    doc.querySelector('meta[name="twitter:image"]')?.getAttribute('content') ||
    doc.querySelector('meta[name="twitter:image:src"]')?.getAttribute('content') ||
    doc.querySelector('meta[itemprop="image"]')?.getAttribute('content') ||
    doc.querySelector('link[rel="image_src"]')?.getAttribute('href') ||
    ldImage ||
    '';
  const candidateLead = sanitizeHttpUrl(rawLeadImg, finalUrl);
  const leadImageUrl =
    candidateLead && !isPlaceholderOrTrackingImage(candidateLead) ? candidateLead : '';

  // 2. Strip non-content tags
  doc
    .querySelectorAll(
      'script, style, noscript, iframe, svg, canvas, form, button, input, select, textarea, nav, header, footer, aside, dialog, template, [role="navigation"], [role="banner"], [role="contentinfo"], [role="complementary"], [aria-hidden="true"]'
    )
    .forEach((el) => el.remove());

  Array.from(doc.querySelectorAll('div, section, ul, ol')).forEach((el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'body' || tag === 'main' || tag === 'article') return;
    if (el.querySelector('article')) return;
    const ident = `${el.getAttribute('class') || ''} ${el.getAttribute('id') || ''}`.replace(/([a-z])([A-Z])/g,'$1-$2').replace(/_/g,'-');
    if (ident.trim() && CLIENT_NEGATIVE_NODE_RE.test(ident)) {
      let pLen = 0;
      el.querySelectorAll('p').forEach((p) => {
        pLen += (p.textContent || '').trim().length;
      });
      if (pLen < 1200) {
        el.remove();
      }
    }
  });

  // 3. Score candidate containers
  const candidates = new Set<Element>();
  [
    '[itemprop="articleBody"]',
    'article',
    '.entry-content',
    '.post-content',
    '.article-body',
    '.article-content',
    '.story-body',
    '.content-body',
    '.article-text', '.article__body', '.news-text', '.news-txt', '.story-content', '.entry-body',
    'main',
  ].forEach((sel) => {
    doc.querySelectorAll(sel).forEach((el) => candidates.add(el));
  });

  doc.querySelectorAll('div, section').forEach((el) => {
    let directPs = 0;
    for (let i = 0; i < el.children.length; i++) {
      if (el.children[i].tagName.toLowerCase() === 'p') directPs++;
    }
    if (directPs >= 2) candidates.add(el);
  });

  const scoreContainer = (el: Element): number => {
    let pTextLen = 0;
    let pCount = 0;
    el.querySelectorAll('p').forEach((p) => {
      const txt = (p.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt.length >= 30) {
        pTextLen += txt.length;
        pCount++;
      }
    });
    if (pTextLen < 120) return 0;

    let linkLen = 0;
    el.querySelectorAll('a').forEach((a) => {
      linkLen += (a.textContent || '').replace(/\s+/g, ' ').trim().length;
    });
    const totalLen = Math.max(1, (el.textContent || '').replace(/\s+/g, ' ').trim().length);
    const linkDensity = Math.min(0.95, linkLen / totalLen);
    let score = pTextLen * (1 - linkDensity * 0.85) + pCount * 40;
    const tag = el.tagName.toLowerCase();
    if (tag === 'article') score *= 1.15;
    if (el.matches('[itemprop="articleBody"],.entry-content,.post-content,.article-body,.article-content,.article-text,.article__body,.news-text,.news-txt,.story-body,.story-content,.entry-body,.content-body')) score *= 2.2;
    if (tag==='main'&&el.querySelector('article')) score *= 0.60;
    return score;
  };

  let bestEl: Element | null = null;
  let bestScore = 0;
  candidates.forEach((el) => {
    const sc = scoreContainer(el);
    if (sc > bestScore) {
      bestScore = sc;
      bestEl = el;
    }
  });

  const root: Element | null = bestEl || doc.body;
  const blocks: ArticleBlock[] = [];
  const seenTexts = new Set<string>();
  const seenImages = new Set<string>();

  const normalizedTitle = metaTitle.replace(/\s+/g, ' ').trim().toLowerCase();

  const linkedText=(node:Element,limit:number)=>{
    const segments:TextSegment[]=[];
    const visit=(n:Node,href?:string)=>{
      if(n.nodeType===3){segments.push({text:n.textContent??'',href});return;}
      if(n.nodeType!==1)return;
      const element=n as Element;
      const tag=element.tagName.toLowerCase();if(tag==='script'||tag==='style')return;
      const next=tag==='a'?sanitizeHttpUrl(element.getAttribute('href'),finalUrl)||undefined:href;
      for(const child of Array.from(n.childNodes))visit(child,next);
    };
    visit(node);return normalizeLinkedText(segments,limit);
  };
  const walk = (container: Element) => {
    for (let i = 0; i < container.children.length; i++) {
      if (blocks.length >= 160) return;
      const el = container.children[i];
      const tag = el.tagName.toLowerCase();
      const ident=`${el.getAttribute('class')||''} ${el.getAttribute('id')||''}`.replace(/([a-z])([A-Z])/g,'$1-$2').replace(/_/g,'-');
      if(['div','section','article','span','figure','ul','ol'].includes(tag)){
        const prose=Array.from(el.querySelectorAll('p')).reduce((n,p)=>n+(p.textContent||'').trim().length,0);
        const linkedCard=el.querySelector('a[href] img')&&el.querySelector('h2,h3,h4')&&prose<160;
        const promoTitle=el.querySelector('h2,h3,h4')?.textContent?.trim()||'';
        const promoBlock=/^(ansa newsroom|video del giorno|foto del giorno|contenuti consigliati|notizie consigliate|da non perdere)(?:\s|[|:–-]|$)/i.test(promoTitle)&&prose<500;
        if((CLIENT_NEGATIVE_NODE_RE.test(ident)&&prose<1200)||linkedCard||promoBlock)continue;
      }

      if (tag === 'h2' || tag === 'h3' || tag === 'h4') {
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (
          text.length >= 4 &&
          text.length <= 240 &&
          !CLIENT_BOILERPLATE_HEADING_RE.test(text) &&
          text.toLowerCase() !== normalizedTitle &&
          !seenTexts.has(text)
        ) {
          seenTexts.add(text);
          blocks.push({ type: 'heading', ...linkedText(el,240) });
        }
        continue;
      }

      if (tag === 'blockquote') {
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (text.length >= 20 && !seenTexts.has(text)) {
          seenTexts.add(text);
          blocks.push({ type: 'quote', ...linkedText(el,1200) });
        }
        continue;
      }

      if (tag === 'ul' || tag === 'ol') {
        const items:string[]=[];const itemLinks:import('../types/feed').ArticleLink[][]=[];
        for(const li of Array.from(el.children)){
          if(li.tagName.toLowerCase()!=='li'||items.length>=20)continue;
          const item=linkedText(li,600);
          if(item.text.length>=18||item.links.length){items.push(item.text);itemLinks.push(item.links);}
        }
        if(items.length>=1)blocks.push({type:'list',items,itemLinks});
        continue;
      }

      if (tag === 'figure' || tag === 'picture' || tag === 'img') {
        const images=tag==='img'?[el]:Array.from(el.querySelectorAll('img'));
        for(const imgEl of images){
          const rawSrc =
            imgEl.getAttribute('src') ||
            imgEl.getAttribute('data-src') ||
            imgEl.getAttribute('data-lazy-src') ||
            imgEl.getAttribute('data-original') ||
            '';
          const widthAttr = Number(imgEl.getAttribute('width') || 0);
          const heightAttr = Number(imgEl.getAttribute('height') || 0);
          if ((widthAttr > 0 && widthAttr < 120) || (heightAttr > 0 && heightAttr < 80)) {
            continue;
          }
          const safeSrc = sanitizeHttpUrl(rawSrc, finalUrl);
          if (safeSrc && isUsefulClientImage(safeSrc) && !seenImages.has(imageKey(safeSrc))) {
            seenImages.add(imageKey(safeSrc));
            const alt = (imgEl.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 200);
            const caption =
              tag === 'figure'
                ? (el.querySelector('figcaption')?.textContent || '')
                    .replace(/\s+/g, ' ')
                    .trim()
                    .slice(0, 260)
                : '';
            blocks.push({
              type: 'image',
              src: safeSrc,
              alt,
              caption: caption || undefined,
            });
          }
        }
        continue;
      }

      if (tag === 'p' || tag === 'a') {
        const nestedImg = el.querySelector('img');
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (nestedImg && text.length < 25) {
          const rawSrc =
            nestedImg.getAttribute('src') ||
            nestedImg.getAttribute('data-src') ||
            nestedImg.getAttribute('data-lazy-src') ||
            '';
          const safeSrc = sanitizeHttpUrl(rawSrc, finalUrl);
          if (safeSrc && isUsefulClientImage(safeSrc) && !seenImages.has(imageKey(safeSrc))) {
            seenImages.add(imageKey(safeSrc));
            blocks.push({
              type: 'image',
              src: safeSrc,
              alt: (nestedImg.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 200),
            });
          }
          continue;
        }

        const linked=linkedText(el,2000);
        if ((!linked.links.length&&text.length<12)||CLIENT_BOILERPLATE_TEXT_RE.test(text)||!linked.text)continue;
        if(!seenTexts.has(text)){seenTexts.add(text);blocks.push({type:'paragraph',...linked});}
        continue;
      }

      if (['div', 'section', 'article', 'main', 'span'].includes(tag)) {
        walk(el);
      }
    }
  };

  if (root) {
    walk(root);
  }

  const extractedCharCount = blocks.reduce((acc, b) => {
    if (b.type === 'list') return acc + b.items.join(' ').length;
    if (b.type === 'image') return acc;
    return acc + b.text.length;
  }, 0);

  if (ldBody && !blocks.some(b=>b.type==='image'||('links' in b&&b.links?.length)||(b.type==='list'&&b.itemLinks?.some(l=>l.length))) && ldBody.length > Math.max(240, extractedCharCount * 1.4)) {
    const ldParagraphs = ldBody
      .split(/\n{2,}|\r\n\r\n/)
      .map((chunk) => chunk.replace(/\s+/g, ' ').trim())
      .filter((chunk) => chunk.length >= 25);
    if (ldParagraphs.length > 0) {
      blocks.length = 0;
      for (const p of ldParagraphs.slice(0, 120)) {
        blocks.push({ type: 'paragraph', text: p.slice(0, 2000) });
      }
    }
  }

  const fullProse = blocks
    .map((b) => {
      if (b.type === 'list') return b.items.join(' ');
      if (b.type === 'image') return '';
      return b.text;
    })
    .join(' ');
  const wordCount = fullProse.split(/\s+/).filter(Boolean).length;
  const readMinutes = Math.max(1, Math.min(45, Math.ceil(wordCount / 190)));

  return {
    url: finalUrl,
    title: metaTitle ? metaTitle.replace(/\s+/g, ' ').trim().slice(0, 300) : undefined,
    author: metaAuthor ? metaAuthor.replace(/\s+/g, ' ').trim().slice(0, 80) : undefined,
    leadImageUrl: leadImageUrl || undefined,
    blocks,
    wordCount,
    readMinutes,
    source: blocks.some((b) => b.type === 'paragraph') ? 'full' : 'rss',
  };
}

function sanitizeServerArticlePayload(
  raw: Partial<FullArticleContent>,
  fallbackUrl: string
): FullArticleContent {
  const cleanBlocks: ArticleBlock[] = [];
  if (Array.isArray(raw.blocks)) {
    for (const b of raw.blocks.slice(0, 160)) {
      if (!b || typeof b !== 'object') continue;
      if (b.type === 'heading' && typeof b.text === 'string' && b.text.trim()) {
        const text=b.text.trim().slice(0,240);cleanBlocks.push({type:'heading',text,links:validatedArticleLinks(text,b.links)});
      } else if (b.type === 'paragraph' && typeof b.text === 'string' && b.text.trim()) {
        const text=b.text.trim().slice(0,2000);cleanBlocks.push({type:'paragraph',text,links:validatedArticleLinks(text,b.links)});
      } else if (b.type === 'quote' && typeof b.text === 'string' && b.text.trim()) {
        const text=b.text.trim().slice(0,1200);cleanBlocks.push({type:'quote',text,links:validatedArticleLinks(text,b.links)});
      } else if (b.type === 'list' && Array.isArray(b.items)) {
        const items:string[]=[];const itemLinks:import('../types/feed').ArticleLink[][]=[];
        for(const [index,item] of b.items.slice(0,20).entries()){
          if(typeof item!=='string'||!item.trim())continue;
          const text=item.trim().slice(0,600);items.push(text);itemLinks.push(validatedArticleLinks(text,b.itemLinks?.[index]));
        }
        if(items.length)cleanBlocks.push({type:'list',items,itemLinks});
      } else if (b.type === 'image' && typeof b.src === 'string' && isSafeHttpUrl(b.src)) {
        cleanBlocks.push({
          type: 'image',
          src: b.src,
          alt: typeof b.alt === 'string' ? b.alt.slice(0, 200) : '',
          caption: typeof b.caption === 'string' && b.caption.trim() ? b.caption.trim().slice(0, 260) : undefined,
        });
      }
    }
  }

  const wordCount =
    typeof raw.wordCount === 'number' && Number.isFinite(raw.wordCount) ? raw.wordCount : 0;
  const readMinutes =
    typeof raw.readMinutes === 'number' && Number.isFinite(raw.readMinutes)
      ? Math.max(1, Math.min(45, Math.round(raw.readMinutes)))
      : Math.max(1, Math.ceil(wordCount / 190));

  return {
    url: typeof raw.url === 'string' && isSafeHttpUrl(raw.url) ? raw.url : fallbackUrl,
    title: typeof raw.title === 'string' ? raw.title.slice(0, 300) : undefined,
    author: typeof raw.author === 'string' ? raw.author.slice(0, 80) : undefined,
    leadImageUrl:
      typeof raw.leadImageUrl === 'string' && isSafeHttpUrl(raw.leadImageUrl)
        ? raw.leadImageUrl
        : undefined,
    blocks: cleanBlocks,
    wordCount,
    readMinutes,
    source: cleanBlocks.some((b) => b.type === 'paragraph') ? 'full' : 'rss',
  };
}

function cacheArticleContent(cacheKey:string,data:FullArticleContent,generation:number) {
  if (generation !== cacheGeneration) return;
  localArticleCache.set(cacheKey,data,LOCAL_ARTICLE_TTL_MS,512+JSON.stringify(data).length*2);
}
export function fetchFullArticle(articleUrl:string,signal?:AbortSignal):Promise<FullArticleContent> {
  const cleanUrl=articleUrl.trim();
  if (!isSafeHttpUrl(cleanUrl)) return Promise.reject(new Error('Indirizzo articolo non valido.'));
  if (signal?.aborted) return Promise.reject(new DOMException('Annullato','AbortError'));
  const cached=localArticleCache.get(cleanUrl);
  if (cached) return Promise.resolve(cached);
  return articleRequests.run(cleanUrl,sharedSignal=>fetchFullArticleUnshared(cleanUrl,sharedSignal),signal);
}
async function fetchFullArticleUnshared(cleanUrl:string,signal:AbortSignal):Promise<FullArticleContent> {
  const generation=cacheGeneration;
  const fetchNatively = async (): Promise<FullArticleContent> => {
    const { text, finalUrl } = await nativeFetchText(
      cleanUrl,
      HTML_ACCEPT, signal
    );
    if (signal.aborted) throw new DOMException('Annullato','AbortError');
    const extracted = extractFullArticleFromDom(text, finalUrl);
    cacheArticleContent(cleanUrl, extracted,generation);
    return extracted;
  };

  if (hasNativeAndroidFetcher() && !API_BASE_URL) {
    return fetchNatively();
  }

  try {
    const res = await diagnosticFetch(apiUrl('/api/rss/article'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({ url: cleanUrl }),
    });
    const data = await parseJsonOrThrow<Partial<FullArticleContent> & { error?: string }>(res);
    if (!res.ok) {
      throw new Error(data.error || 'Impossibile caricare il testo completo dell’articolo.');
    }
    const clean = sanitizeServerArticlePayload(data, cleanUrl);
    cacheArticleContent(cleanUrl, clean,generation);
    return clean;
  } catch (err) {
    if (signal?.aborted) throw err;
    if (err instanceof Error && err.message === 'NON_JSON_RESPONSE' && hasNativeAndroidFetcher()) {
      return fetchNatively();
    }
    throw err;
  }
}

let lastWidgetPayload:string|undefined;
export function clearNativeWidgetArchive(): boolean {
  lastWidgetPayload=undefined;
  if (typeof window === 'undefined') return true;
  try {
    const bridge = (window as unknown as SfogliaNativeGlobal).SfogliaNative;
    return bridge?.clearWidgetArchive?.() ?? true;
  } catch { return false; }
}

export function syncNativeWidget(articles: Article[], feeds: FeedSource[], force=false): void {
  if (typeof window === 'undefined') return;
  try {
    const win = window as unknown as SfogliaNativeGlobal;
    const bridge = win.SfogliaNative;
    if (!bridge || typeof bridge.syncWidgetData !== 'function') return;

    const compactArticles = sortArticlesByDateDesc(articles)
      .slice(0, 500)
      .map((a) => ({
        title: a.title,
        link: a.link,
        sourceName: a.sourceName,
        category: a.category || '',
        imageUrl: a.imageUrl || '',
        publishedAt: a.publishedAt,
      }));

    const enabledFeedSources = feeds
      .filter((f) => f.enabled)
      .slice(0, 50)
      .map((f) => ({
        name: f.name,
        url: f.url,
        category: f.category || '',
      }));

    const articleJson=JSON.stringify(compactArticles), feedJson=JSON.stringify(enabledFeedSources);
    const payload=articleJson+"\n"+feedJson;
    if(!force&&lastWidgetPayload===payload)return;
    bridge.syncWidgetData(articleJson,feedJson);
    lastWidgetPayload=payload;
  } catch {
    // Ignore when running outside the Android wrapper
  }
}

export function syncNativeWidgetTextSize(size: 'sm' | 'md' | 'lg' | 'xl'): void {
  if (typeof window === 'undefined') return;
  try {
    const win = window as unknown as SfogliaNativeGlobal;
    const bridge = win.SfogliaNative;
    if (!bridge || typeof bridge.setWidgetTextSize !== 'function') return;
    bridge.setWidgetTextSize(size);
  } catch {
    // Ignore when running outside the Android wrapper
  }
}

export function syncNativeWidgetPalette(palette: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    (window as unknown as SfogliaNativeGlobal).SfogliaNative?.syncWidgetPalette?.(JSON.stringify(palette));
  } catch { /* Older native wrapper */ }
}

export function syncNativeWidgetConfig(config: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    const win = window as unknown as SfogliaNativeGlobal;
    const bridge = win.SfogliaNative;
    if (!bridge || typeof bridge.syncWidgetConfig !== 'function') return;
    bridge.syncWidgetConfig(JSON.stringify(config));
  } catch {
    // Ignore when running outside the Android wrapper
  }
}

export function syncNativeWidgetArticleState(
  readLinks: readonly string[],
  savedLinks: readonly string[]
): void {
  if (typeof window === 'undefined') return;
  try {
    const win = window as unknown as SfogliaNativeGlobal;
    const bridge = win.SfogliaNative;
    if (!bridge || typeof bridge.syncWidgetArticleState !== 'function') return;
    bridge.syncWidgetArticleState(
      JSON.stringify(readLinks.slice(-1500)),
      JSON.stringify(savedLinks.slice(-500))
    );
  } catch {
    // Ignore when running outside the Android wrapper
  }
}

export interface NativeWidgetActionPayload {
  action: string;
  url?: string;
  title?: string;
  sourceName?: string;
  widgetId?: number;
}

export function consumePendingNativeWidgetAction(): NativeWidgetActionPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const win = window as unknown as SfogliaNativeGlobal;
    const bridge = win.SfogliaNative;
    if (!bridge || typeof bridge.consumePendingWidgetAction !== 'function') return null;
    const raw = bridge.consumePendingWidgetAction();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed.action !== 'string' || !parsed.action.trim()) return null;
    return {
      action: parsed.action.trim(),
      url: typeof parsed.url === 'string' ? parsed.url : undefined,
      title: typeof parsed.title === 'string' ? parsed.title : undefined,
      sourceName: typeof parsed.sourceName === 'string' ? parsed.sourceName : undefined,
      widgetId: typeof parsed.widgetId === 'number' ? parsed.widgetId : undefined,
    };
  } catch {
    return null;
  }
}

export interface NativeWidgetSavedMutation {
  link: string;
  title: string;
  sourceName: string;
  imageUrl: string;
  publishedAt: string;
  saved: boolean;
}

export interface NativeWidgetMutationsPayload {
  readLinks: string[];
  savedToggles: NativeWidgetSavedMutation[];
}

export function consumePendingNativeWidgetMutations(): NativeWidgetMutationsPayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const win = window as unknown as SfogliaNativeGlobal;
    const bridge = win.SfogliaNative;
    if (!bridge || typeof bridge.consumePendingWidgetMutations !== 'function') return null;
    const raw = bridge.consumePendingWidgetMutations();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const readLinks = Array.isArray(parsed.readLinks)
      ? parsed.readLinks.filter((item): item is string => typeof item === 'string' && item.length > 0)
      : [];
    const savedToggles = Array.isArray(parsed.savedToggles)
      ? parsed.savedToggles
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item) => ({
            link: typeof item.link === 'string' ? item.link : '',
            title: typeof item.title === 'string' ? item.title : '',
            sourceName: typeof item.sourceName === 'string' ? item.sourceName : '',
            imageUrl: typeof item.imageUrl === 'string' ? item.imageUrl : '',
            publishedAt: typeof item.publishedAt === 'string' ? item.publishedAt : '',
            saved: Boolean(item.saved),
          }))
          .filter((item) => item.link.length > 0)
      : [];
    if (readLinks.length === 0 && savedToggles.length === 0) return null;
    return { readLinks, savedToggles };
  } catch {
    return null;
  }
}

export function canPinNativeWidget(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as SfogliaNativeGlobal;
  return typeof win.SfogliaNative?.requestPinWidget === 'function';
}

export function requestPinNativeWidget(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const win = window as unknown as SfogliaNativeGlobal;
    return Boolean(win.SfogliaNative?.requestPinWidget?.());
  } catch {
    return false;
  }
}

export function shareNativeBackupFile(filename: string, jsonContent: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const win = window as unknown as SfogliaNativeGlobal;
    const bridge = win.SfogliaNative;
    if (!bridge || typeof bridge.shareBackupFile !== 'function') return false;
    return Boolean(bridge.shareBackupFile(filename, jsonContent));
  } catch {
    return false;
  }
}

export async function shareArticle(
  title: string,
  url: string
): Promise<'shared' | 'copied' | 'cancelled' | 'error'> {
  if (typeof window === 'undefined' || !isSafeHttpUrl(url)) return 'error';
  const safeUrl = url.trim();
  const safeTitle = title.trim();

  // Prefer native Android ACTION_SEND chooser inside the APK wrapper
  try {
    const win = window as unknown as SfogliaNativeGlobal;
    const bridge = win.SfogliaNative;
    if (bridge && typeof bridge.shareArticle === 'function') {
      if (bridge.shareArticle(safeTitle, safeUrl)) {
        return 'shared';
      }
    }
  } catch {
    // Fall through to Web Share API / clipboard
  }

  // Web Share API (mobile browsers & supported desktops)
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: safeTitle || undefined,
        text: safeTitle || undefined,
        url: safeUrl,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to clipboard copy
    }
  }

  // Clipboard fallback
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(safeUrl);
      return 'copied';
    }
  } catch {
    // Try legacy execCommand fallback
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = safeUrl;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok ? 'copied' : 'error';
  } catch {
    return 'error';
  }
}

const coverMetadata = new CoverMetadataResolver(automaticCoverBudget);
/** Only temporary network data; never touches saved articles or offline archive. */
export function clearTemporaryNetworkCaches() {
  cacheGeneration++;
  localFeedCache.clear();
  localArticleCache.clear();
  coverMetadata.clear();
  imageFailureCache.clear();
}
/** Release disposable reader assets under OS memory pressure; keep feeds and saved content. */
export function trimReaderCaches(){
  cacheGeneration++;
  localArticleCache.clear();
  coverMetadata.clear();
  imageFailureCache.clear();
  localFeedCache.prune();
}
export function pruneTemporaryNetworkCaches() {
  localFeedCache.prune();
  localArticleCache.prune();
  coverMetadata.prune();
  imageFailureCache.prune();
}

/** Bounded cache sizes are estimates, not actual process RAM. */
export function getTemporaryNetworkCacheMetrics(){
  pruneTemporaryNetworkCaches();
  return {feeds:{entries:localFeedCache.size,estimatedBytes:localFeedCache.weight,...localFeedCache.metrics},articles:{entries:localArticleCache.size,estimatedBytes:localArticleCache.weight,...localArticleCache.metrics},
    covers:coverMetadata.metrics,imageFailures:imageFailureCache.metrics};
}

function extractOgImagesFromHtml(html:string,finalUrl:string):string[] {
  const doc=new DOMParser().parseFromString(html.slice(0,140_000),'text/html');
  const raw:unknown[]=[];
  const metaSelectors=['meta[property="og:image:secure_url"]','meta[property="og:image"]','meta[property="og:image:url"]','meta[name="twitter:image"]','meta[property="twitter:image"]','meta[name="twitter:image:src"]','meta[itemprop="image"]'];
  for(const selector of metaSelectors)for(const el of Array.from(doc.querySelectorAll(selector)).slice(0,6))raw.push(el.getAttribute('content'));
  raw.push(doc.querySelector('link[rel="image_src"]')?.getAttribute('href'));
  for(const el of Array.from(doc.querySelectorAll('script[type="application/ld+json"]')).slice(0,12))raw.push(...jsonLdCoverValues(el.textContent||''));
  const article=doc.querySelector('article, main, .entry-content, .post-content');
  if(article) {
    // Limit DOM work and use lazy/responsive attributes before the ordinary src.
    for(const el of Array.from(article.querySelectorAll('img')).slice(0,12)){
      const w=Number(el.getAttribute('width')||0),h=Number(el.getAttribute('height')||0);
      if((w>0&&w<60)||(h>0&&h<60))continue;
      raw.push(el.getAttribute('data-src'),el.getAttribute('data-lazy-src'),el.getAttribute('data-original'),pickBestImageFromSrcset(el.getAttribute('data-srcset')||el.getAttribute('srcset'),finalUrl),el.getAttribute('src'));
    }
  }
  return collectCoverCandidates(raw,finalUrl);
}

export async function fetchArticleOgImage(articleUrl:string,signal?:AbortSignal,excluded:readonly string[]=[],automatic=false):Promise<CoverLookupResult> {
  if(typeof window==='undefined'||!isSafeHttpUrl(articleUrl)||articleUrl.length>1000||signal?.aborted)return {url:'',status:'deferred'};
  const key=articleUrl.trim();
  return coverMetadata.lookup({key,automatic,signal,online:isNetworkOnline,
    allowed:url=>!excluded.includes(url)&&!imageFailureCache.isBlocked(url),
    record:event=>recordCoverOutcome(key,event),
    fetch:async(sharedSignal,refresh)=>{
      if(hasNativeAndroidFetcher()&&!API_BASE_URL){
        const {text,finalUrl}=await nativeFetchText(key,HTML_ACCEPT,sharedSignal);
        return {urls:sharedSignal.aborted?[]:extractOgImagesFromHtml(text,finalUrl)};
      }
      const res=await diagnosticFetch(apiUrl(`/api/rss/og-image?url=${encodeURIComponent(key)}${refresh?'&refresh=1':''}`),{signal:sharedSignal});
      if(!res.ok)return {urls:[],transient:true};
      const data=await parseJsonOrThrow<{imageUrl?:string;imageCandidates?:unknown[]}>(res);
      return {urls:collectCoverCandidates((Array.isArray(data.imageCandidates)?data.imageCandidates.slice(0,MAX_COVER_CANDIDATES):[data.imageUrl]),key)};
    },
  });
}
