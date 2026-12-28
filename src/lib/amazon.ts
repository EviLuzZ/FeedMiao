import { diagnosticFetch } from './diagnosticCounters';
import {SharedRequests} from './resourceBudget';
import {RequestFailure,RequestBackoff} from './requestBackoff';
import { isSafeHttpUrl } from '../types/feed';
import { API_BASE_URL, apiUrl } from './api';
import { hasNativeAndroidFetcher, nativeFetchText } from './clientRss';

export interface AmazonPricePoint {
  price: number;
  recordedAt: string; // ISO string
  source: 'auto' | 'manual';
}

export interface AmazonProduct {
  id: string; // e.g. `amz_amazon.it_B0...` or hash
  asin: string;
  url: string;
  domain: string;
  title: string;
  imageUrl: string;
  currency: string;
  currentPrice: number | null;
  listPrice: number | null;
  targetPrice: number | null;
  availability: 'available' | 'out_of_stock' | 'unknown';
  notifyOnAnyDrop: boolean;
  enabled: boolean;
  hasUnreadDrop: boolean;
  priceHistory: AmazonPricePoint[];
  addedAt: string;
  lastCheckedAt: string | null;
  lastError: string | null;
}

export interface AmazonCaptchaInfo {
  sessionId: string;
  imageUrl: string;
}

export interface AmazonFetchResult {
  ok: boolean;
  blocked?: boolean;
  asin: string;
  url: string;
  domain: string;
  title: string;
  imageUrl: string;
  price: number | null;
  listPrice: number | null;
  currency: string;
  availability: 'available' | 'out_of_stock' | 'unknown';
  captcha?: AmazonCaptchaInfo;
  error?: string;
  fetchedAt: string;
}

export interface AmazonProductStatus {
  productId: string;
  checking: boolean;
  ok?: boolean;
  blocked?: boolean;
  error?: string;
}

export interface AmazonPriceStats {
  current: number | null;
  previous: number | null;
  min: number | null;
  max: number | null;
  avg: number | null;
  deltaFromPrev: number | null;
  percentFromPrev: number | null;
  deltaFromMax: number | null;
  percentFromMax: number | null;
  isHistoricalLow: boolean;
  hitTarget: boolean;
}

const LS_AMAZON_PRODUCTS_KEY = 'feedmiao_amazon_products_v1';
const MAX_PRODUCTS = 40;
const MAX_HISTORY_POINTS = 240;

const ALLOWED_AMAZON_HOST_RE =
  /^(?:www\.|smile\.|m\.)?amazon\.(?:it|com|de|fr|es|co\.uk|nl|be|se|pl|com\.br|ca|com\.mx|co\.jp|in|com\.au)$/i;
const ALLOWED_AMAZON_SHORT_HOST_RE = /^(?:www\.)?(?:amzn\.eu|amzn\.to|a\.co)$/i;

export function isAllowedAmazonUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (/^[A-Z0-9]{10}$/i.test(trimmed)) return true;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    return ALLOWED_AMAZON_HOST_RE.test(host) || ALLOWED_AMAZON_SHORT_HOST_RE.test(host);
  } catch {
    return false;
  }
}

export function extractAmazonAsin(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (/^[A-Z0-9]{10}$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  const patterns = [
    /\/dp\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /\/gp\/product\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /\/gp\/aw\/d\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /\/gp\/offer-listing\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /\/product\/([A-Z0-9]{10})(?:[/?#]|$)/i,
    /[?&]asin=([A-Z0-9]{10})(?:[&#]|$)/i,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m?.[1]) return m[1].toUpperCase();
  }
  return null;
}

export function normalizeAmazonInputUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 1000) return null;
  if (/^[A-Z0-9]{10}$/i.test(trimmed)) {
    return `https://www.amazon.it/dp/${trimmed.toUpperCase()}`;
  }
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (!ALLOWED_AMAZON_HOST_RE.test(host) && !ALLOWED_AMAZON_SHORT_HOST_RE.test(host)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function canonicalDomain(hostname: string): string {
  const clean = hostname.toLowerCase().replace(/^(?:www|smile|m)\./, '');
  return ALLOWED_AMAZON_HOST_RE.test(clean) ? clean : 'amazon.it';
}

function simpleHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function makeAmazonProductId(domain: string, asin: string, url: string): string {
  if (asin) {
    return `amz_${domain.replace(/[^a-z0-9.]/gi, '')}_${asin.toUpperCase()}`;
  }
  return `amz_${simpleHash(url.toLowerCase())}`;
}

export function parseLocalizedPrice(raw: string | undefined | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw
    .replace(/\u00a0/g, ' ')
    .replace(/[^\d.,]/g, '')
    .trim();
  if (!cleaned) return null;

  let normalized = cleaned;
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');

  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastComma > -1) {
    const afterComma = cleaned.slice(lastComma + 1);
    if (afterComma.length === 2 || afterComma.length === 1) {
      normalized = cleaned.replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (lastDot > -1) {
    const afterDot = cleaned.slice(lastDot + 1);
    if (afterDot.length === 3 && cleaned.length >= 5) {
      normalized = cleaned.replace(/\./g, '');
    }
  }

  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num) || num <= 0 || num > 250000) return null;
  return Math.round(num * 100) / 100;
}

export function formatAmazonPrice(
  value: number | null | undefined,
  currency = 'EUR'
): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const safeCurrency = /^[A-Z]{3}$/.test(currency) ? currency : 'EUR';
  try {
    return new Intl.NumberFormat('it-IT', {
      style: 'currency',
      currency: safeCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${value.toFixed(2).replace('.', ',')} €`;
  }
}

export function computePriceStats(product: AmazonProduct): AmazonPriceStats {
  const history = product.priceHistory;
  const current =
    typeof product.currentPrice === 'number' && Number.isFinite(product.currentPrice)
      ? product.currentPrice
      : history.length > 0
        ? history[history.length - 1].price
        : null;

  if (history.length === 0) {
    return {
      current,
      previous: null,
      min: current,
      max: current,
      avg: current,
      deltaFromPrev: null,
      percentFromPrev: null,
      deltaFromMax: null,
      percentFromMax: null,
      isHistoricalLow: false,
      hitTarget: Boolean(
        current !== null &&
          product.targetPrice !== null &&
          current <= product.targetPrice
      ),
    };
  }

  let min = history[0].price;
  let max = history[0].price;
  let sum = 0;
  for (const pt of history) {
    if (pt.price < min) min = pt.price;
    if (pt.price > max) max = pt.price;
    sum += pt.price;
  }
  const avg = Math.round((sum / history.length) * 100) / 100;

  let previous: number | null = null;
  if (current !== null) {
    for (let i = history.length - 2; i >= 0; i--) {
      if (Math.abs(history[i].price - current) >= 0.005) {
        previous = history[i].price;
        break;
      }
    }
    if (previous === null && history.length >= 2) {
      previous = history[history.length - 2].price;
    }
  }

  const deltaFromPrev =
    current !== null && previous !== null
      ? Math.round((current - previous) * 100) / 100
      : null;
  const percentFromPrev =
    deltaFromPrev !== null && previous && previous > 0
      ? Math.round((deltaFromPrev / previous) * 1000) / 10
      : null;

  const deltaFromMax =
    current !== null && max > 0 ? Math.round((current - max) * 100) / 100 : null;
  const percentFromMax =
    deltaFromMax !== null && max > 0
      ? Math.round((deltaFromMax / max) * 1000) / 10
      : null;

  return {
    current,
    previous,
    min,
    max,
    avg,
    deltaFromPrev,
    percentFromPrev,
    deltaFromMax,
    percentFromMax,
    isHistoricalLow: Boolean(
      current !== null && history.length >= 2 && current <= min && max > min
    ),
    hitTarget: Boolean(
      current !== null &&
        product.targetPrice !== null &&
        current <= product.targetPrice
    ),
  };
}

export function appendPricePoint(
  history: AmazonPricePoint[],
  newPrice: number,
  source: 'auto' | 'manual',
  recordedAt: string | number = new Date().toISOString()
): AmazonPricePoint[] {
  const rounded = Math.round(newPrice * 100) / 100;
  if (!Number.isFinite(rounded) || rounded <= 0) return history;

  const parsedMs =
    typeof recordedAt === 'number' && Number.isFinite(recordedAt)
      ? recordedAt
      : typeof recordedAt === 'string'
        ? Date.parse(recordedAt)
        : NaN;
  const iso = Number.isFinite(parsedMs) && Math.abs(parsedMs) <= 8.64e15 ? new Date(parsedMs).toISOString() : new Date().toISOString();
  const ts = Date.parse(iso);

  const sorted = [...history].sort(
    (a, b) => (Date.parse(a.recordedAt) || 0) - (Date.parse(b.recordedAt) || 0)
  );
  // Native background events can be replayed out of chronological order.
  if (sorted.some(point => Math.abs(point.price - rounded) < 0.005 &&
      Math.abs(Date.parse(point.recordedAt) - ts) < 1000)) return sorted;
  const last = sorted[sorted.length - 1];
  if (last) {
    const samePrice = Math.abs(last.price - rounded) < 0.005;
    const elapsedMs = ts - (Date.parse(last.recordedAt) || 0);
    // Avoid flooding identical readings within 15 minutes during frequent checks
    if (samePrice && source === 'auto' && elapsedMs >= 0 && elapsedMs < 15 * 60 * 1000) {
      return sorted;
    }
  }

  return [...sorted, { price: rounded, recordedAt: iso, source }]
    .sort((a, b) => (Date.parse(a.recordedAt) || 0) - (Date.parse(b.recordedAt) || 0))
    .slice(-MAX_HISTORY_POINTS);
}

function sanitizeHistoryPoint(raw: unknown): AmazonPricePoint | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<AmazonPricePoint>;
  if (typeof rec.price !== 'number' || !Number.isFinite(rec.price) || rec.price <= 0) {
    return null;
  }
  const recordedAt =
    typeof rec.recordedAt === 'string' && Number.isFinite(Date.parse(rec.recordedAt))
      ? rec.recordedAt
      : new Date().toISOString();
  return {
    price: Math.round(rec.price * 100) / 100,
    recordedAt,
    source: rec.source === 'manual' ? 'manual' : 'auto',
  };
}

function sanitizeProduct(raw: unknown): AmazonProduct | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Partial<AmazonProduct>;
  if (typeof rec.url !== 'string' || !isSafeHttpUrl(rec.url)) return null;
  if (!isAllowedAmazonUrl(rec.url)) return null;

  let domain = typeof rec.domain === 'string' ? rec.domain : 'amazon.it';
  try {
    domain = canonicalDomain(new URL(rec.url).hostname);
  } catch {
    domain = 'amazon.it';
  }
  const asin =
    typeof rec.asin === 'string' && /^[A-Z0-9]{10}$/i.test(rec.asin)
      ? rec.asin.toUpperCase()
      : extractAmazonAsin(rec.url) || '';
  const id =
    typeof rec.id === 'string' && rec.id.startsWith('amz_')
      ? rec.id.slice(0, 80)
      : makeAmazonProductId(domain, asin, rec.url);

  const history = Array.isArray(rec.priceHistory)
    ? rec.priceHistory
        .map(sanitizeHistoryPoint)
        .filter((p): p is AmazonPricePoint => p !== null)
        .slice(-MAX_HISTORY_POINTS)
    : [];

  const currentPrice =
    typeof rec.currentPrice === 'number' &&
    Number.isFinite(rec.currentPrice) &&
    rec.currentPrice > 0
      ? Math.round(rec.currentPrice * 100) / 100
      : history.length > 0
        ? history[history.length - 1].price
        : null;

  const listPrice =
    typeof rec.listPrice === 'number' &&
    Number.isFinite(rec.listPrice) &&
    rec.listPrice > 0
      ? Math.round(rec.listPrice * 100) / 100
      : null;

  const targetPrice =
    typeof rec.targetPrice === 'number' &&
    Number.isFinite(rec.targetPrice) &&
    rec.targetPrice > 0
      ? Math.round(rec.targetPrice * 100) / 100
      : null;

  const availability =
    rec.availability === 'available' || rec.availability === 'out_of_stock'
      ? rec.availability
      : 'unknown';

  return {
    id,
    asin,
    url: rec.url.slice(0, 1000),
    domain,
    title:
      typeof rec.title === 'string' && rec.title.trim()
        ? rec.title.trim().slice(0, 260)
        : asin
          ? `Prodotto Amazon (${asin})`
          : 'Prodotto Amazon',
    imageUrl:
      typeof rec.imageUrl === 'string' && isSafeHttpUrl(rec.imageUrl)
        ? rec.imageUrl.trim().slice(0, 1000)
        : '',
    currency:
      typeof rec.currency === 'string' && /^[A-Z]{3}$/.test(rec.currency)
        ? rec.currency
        : 'EUR',
    currentPrice,
    listPrice,
    targetPrice,
    availability,
    notifyOnAnyDrop: rec.notifyOnAnyDrop !== false,
    enabled: rec.enabled !== false,
    hasUnreadDrop: Boolean(rec.hasUnreadDrop),
    priceHistory: history,
    addedAt:
      typeof rec.addedAt === 'string' && rec.addedAt
        ? rec.addedAt
        : new Date().toISOString(),
    lastCheckedAt:
      typeof rec.lastCheckedAt === 'string' && rec.lastCheckedAt
        ? rec.lastCheckedAt
        : null,
    lastError:
      typeof rec.lastError === 'string' && rec.lastError.trim()
        ? rec.lastError.trim().slice(0, 260)
        : null,
  };
}

export function loadAmazonProducts(): AmazonProduct[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LS_AMAZON_PRODUCTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: AmazonProduct[] = [];
    for (const item of parsed.slice(0, MAX_PRODUCTS)) {
      const clean = sanitizeProduct(item);
      if (!clean || seen.has(clean.id)) continue;
      seen.add(clean.id);
      out.push(clean);
    }
    return out;
  } catch {
    return [];
  }
}

export function saveAmazonProducts(products: AmazonProduct[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LS_AMAZON_PRODUCTS_KEY,
      JSON.stringify(products.slice(0, MAX_PRODUCTS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function mergeImportedAmazonProducts(importedRaw: unknown[]): number {
  const existing = loadAmazonProducts();
  const byId = new Map<string, AmazonProduct>();
  for (const p of existing) {
    byId.set(p.id, p);
  }
  let added = 0;
  for (const raw of importedRaw.slice(0, MAX_PRODUCTS)) {
    const clean = sanitizeProduct(raw);
    if (!clean) continue;
    if (!byId.has(clean.id)) {
      byId.set(clean.id, clean);
      added++;
    }
  }
  saveAmazonProducts(Array.from(byId.values()).slice(0, MAX_PRODUCTS));
  return added;
}

function detectCurrencyBrowser(domain: string, rawText: string): string {
  if (rawText.includes('£') || domain.endsWith('.co.uk')) return 'GBP';
  if (rawText.includes('$') && !rawText.includes('€')) {
    if (domain.endsWith('.ca')) return 'CAD';
    if (domain.endsWith('.com.au')) return 'AUD';
    if (domain.endsWith('.com.mx')) return 'MXN';
    return 'USD';
  }
  if (rawText.includes('¥') || domain.endsWith('.co.jp')) return 'JPY';
  if (rawText.includes('₹') || domain.endsWith('.in')) return 'INR';
  if (rawText.includes('R$') || domain.endsWith('.com.br')) return 'BRL';
  return 'EUR';
}

function isAmazonImageHost(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const h = u.hostname.toLowerCase();
    return (
      h === 'm.media-amazon.com' ||
      h.endsWith('.media-amazon.com') ||
      h.endsWith('.ssl-images-amazon.com') ||
      h.endsWith('.images-amazon.com')
    );
  } catch {
    return false;
  }
}

export function buildAmazonCdnImageUrl(asin: string, domain: string): string {
  const cleanAsin = asin.trim().toUpperCase();
  if (!/^[A-Z0-9]{10}$/.test(cleanAsin)) return '';
  const d = domain.toLowerCase();
  const host =
    d.endsWith('.co.jp') || d.endsWith('.in') || d.endsWith('.com.au') || d.endsWith('.sg')
      ? 'images-fe.ssl-images-amazon.com'
      : d.endsWith('.com') || d.endsWith('.ca') || d.endsWith('.com.mx') || d.endsWith('.com.br')
        ? 'images-na.ssl-images-amazon.com'
        : 'images-eu.ssl-images-amazon.com';
  return `https://${host}/images/P/${cleanAsin}.01.LZZZZZZZ.jpg`;
}

export function getAmazonImageCandidates(
  imageUrl: string,
  asin?: string,
  domain?: string,
  url?: string
): string[] {
  const out: string[] = [];
  const push = (candidate: string) => {
    if (!candidate || !isSafeHttpUrl(candidate)) return;
    if (!out.includes(candidate)) out.push(candidate);
  };

  if (imageUrl) push(imageUrl);

  const resolvedAsin = (
    asin?.trim() ||
    (url ? extractAmazonAsin(url) || '' : '')
  ).toUpperCase();

  if (/^[A-Z0-9]{10}$/.test(resolvedAsin)) {
    const d = (domain || 'amazon.it').toLowerCase();
    const orderedHosts =
      d.endsWith('.co.jp') || d.endsWith('.in') || d.endsWith('.com.au') || d.endsWith('.sg')
        ? [
            'images-fe.ssl-images-amazon.com',
            'images-eu.ssl-images-amazon.com',
            'images-na.ssl-images-amazon.com',
          ]
        : d.endsWith('.com') || d.endsWith('.ca') || d.endsWith('.com.mx') || d.endsWith('.com.br')
          ? [
              'images-na.ssl-images-amazon.com',
              'images-eu.ssl-images-amazon.com',
              'images-fe.ssl-images-amazon.com',
            ]
          : [
              'images-eu.ssl-images-amazon.com',
              'images-na.ssl-images-amazon.com',
              'images-fe.ssl-images-amazon.com',
            ];
    for (const host of orderedHosts) {
      push(`https://${host}/images/P/${resolvedAsin}.01.LZZZZZZZ.jpg`);
    }
  }

  return out;
}

function parseAmazonHtmlInBrowser(html: string, finalUrl: string): AmazonFetchResult {
  let domain = 'amazon.it';
  try {
    domain = canonicalDomain(new URL(finalUrl).hostname);
  } catch {
    domain = 'amazon.it';
  }
  const asin = extractAmazonAsin(finalUrl) || '';
  const canonicalUrl = asin ? `https://www.${domain}/dp/${asin}` : finalUrl;
  const cdnFallbackImg = buildAmazonCdnImageUrl(asin, domain);
  const lowerHead = html.slice(0, 60000).toLowerCase();

  const isCaptcha =
    lowerHead.includes('validatecaptcha') ||
    lowerHead.includes('type the characters you see in this image') ||
    lowerHead.includes('digita i caratteri che vedi in questa immagine');

  if (isCaptcha && !html.includes('productTitle') && !html.includes('corePrice')) {
    return {
      ok: false,
      blocked: true,
      asin,
      url: canonicalUrl,
      domain,
      title: '',
      imageUrl: cdnFallbackImg,
      price: null,
      listPrice: null,
      currency: detectCurrencyBrowser(domain, ''),
      availability: 'unknown',
      error:
        'Amazon ha temporaneamente richiesto una verifica anti-bot per questa pagina. Puoi salvare il prodotto inserendo il prezzo iniziale e aggiornarlo quando vuoi.',
      fetchedAt: new Date().toISOString(),
    };
  }

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const rawTitle =
    doc.querySelector('#productTitle')?.textContent ||
    doc.querySelector('#title')?.textContent ||
    doc.querySelector('meta[property="og:title"]')?.getAttribute('content') ||
    '';
  const title = rawTitle
    .replace(/\s+/g, ' ')
    .replace(/\s*[:|-]\s*Amazon\.\S+.*$/i, '')
    .trim()
    .slice(0, 260);

  let imageUrl = '';
  const imgSelectors = [
    '#landingImage',
    '#imgBlkFront',
    '#ebooksImgBlkFront',
    '#main-image',
    '#imgTagWrapperId img',
  ];
  for (const sel of imgSelectors) {
    const el = doc.querySelector(sel);
    if (!el) continue;
    const hires =
      el.getAttribute('data-old-hires') || el.getAttribute('data-zoom-hires') || '';
    if (hires && isSafeHttpUrl(hires)) {
      imageUrl = hires;
      break;
    }
    const dynJson = el.getAttribute('data-a-dynamic-image') || '';
    if (dynJson) {
      try {
        const parsed = JSON.parse(dynJson) as Record<string, number[]>;
        const best = Object.entries(parsed).sort(
          (a, b) => (b[1]?.[0] || 0) - (a[1]?.[0] || 0)
        )[0];
        if (best?.[0] && isSafeHttpUrl(best[0])) {
          imageUrl = best[0];
          break;
        }
      } catch {
        // Ignore
      }
    }
    const srcAttr = el.getAttribute('src') || '';
    if (
      srcAttr &&
      !srcAttr.startsWith('data:') &&
      isSafeHttpUrl(srcAttr) &&
      !srcAttr.includes('transparent-pixel') &&
      !srcAttr.includes('grey-pixel')
    ) {
      imageUrl = srcAttr;
      break;
    }
  }
  if (!imageUrl) {
    for (const metaSel of [
      'meta[property="og:image:secure_url"]',
      'meta[property="og:image"]',
      'meta[name="twitter:image"]',
    ]) {
      const cand = doc.querySelector(metaSel)?.getAttribute('content') || '';
      if (
        cand &&
        isSafeHttpUrl(cand) &&
        !cand.includes('transparent-pixel') &&
        !cand.includes('grey-pixel')
      ) {
        imageUrl = cand;
        break;
      }
    }
  }
  if (!imageUrl) {
    const ldScripts = doc.querySelectorAll('script[type="application/ld+json"]');
    for (const script of Array.from(ldScripts)) {
      const rawJson = script.textContent?.trim() || '';
      if (!rawJson || rawJson.length > 200_000) continue;
      try {
        const parsed = JSON.parse(rawJson) as Record<string, unknown>;
        const imgField = parsed.image;
        const firstImg =
          typeof imgField === 'string'
            ? imgField
            : Array.isArray(imgField) && typeof imgField[0] === 'string'
              ? imgField[0]
              : '';
        if (firstImg && isSafeHttpUrl(firstImg)) {
          imageUrl = firstImg;
          break;
        }
      } catch {
        // Ignore
      }
    }
  }
  if (!imageUrl) {
    const scriptImgMatch = html.match(
      /"(?:hiRes|large|mainUrl)"\s*:\s*"(https:\/\/(?:m\.media-amazon\.com|images-[a-z]+\.ssl-images-amazon\.com)\/images\/I\/[^"\\]+)"/i
    );
    if (
      scriptImgMatch?.[1] &&
      isAmazonImageHost(scriptImgMatch[1]) &&
      isSafeHttpUrl(scriptImgMatch[1])
    ) {
      imageUrl = scriptImgMatch[1];
    }
  }
  if (!imageUrl && cdnFallbackImg) {
    imageUrl = cdnFallbackImg;
  }

  const selectors = [
    '#corePriceDisplay_desktop_feature_div .priceToPay .a-offscreen',
    '#corePriceDisplay_desktop_feature_div .a-price:not(.a-text-price) .a-offscreen',
    '#corePrice_feature_div .a-price:not(.a-text-price) .a-offscreen',
    '#corePrice_mobile_feature_div .priceToPay .a-offscreen',
    '#corePrice_mobile_feature_div .a-price:not(.a-text-price) .a-offscreen',
    '#apex_offerDisplay_mobile .priceToPay .a-offscreen',
    '#apex_offerDisplay_desktop .priceToPay .a-offscreen',
    '#priceblock_dealprice',
    '#priceblock_ourprice',
    '#priceblock_saleprice',
    '#price_inside_buybox',
    '#newBuyBoxPrice',
    '.reinventPricePriceToPayMargin .a-offscreen',
  ];

  let rawMatched = '';
  let price: number | null = null;
  for (const sel of selectors) {
    const text = doc.querySelector(sel)?.textContent || '';
    const num = parseLocalizedPrice(text);
    if (num !== null) {
      price = num;
      rawMatched = text;
      break;
    }
  }

  if (price === null) {
    const scope = doc.querySelector(
      '#corePriceDisplay_desktop_feature_div .priceToPay, #corePrice_feature_div .priceToPay, #corePrice_mobile_feature_div .priceToPay, #apex_offerDisplay_mobile .priceToPay'
    );
    if (scope) {
      const whole = (scope.querySelector('.a-price-whole')?.textContent || '').replace(
        /[^\d]/g,
        ''
      );
      const frac = (scope.querySelector('.a-price-fraction')?.textContent || '').replace(
        /[^\d]/g,
        ''
      );
      if (whole) {
        const num = parseLocalizedPrice(`${whole},${frac || '00'}`);
        if (num !== null) {
          price = num;
          rawMatched = scope.textContent || '';
        }
      }
    }
  }

  let listPrice: number | null = null;
  for (const sel of [
    '#corePriceDisplay_desktop_feature_div .basisPrice .a-offscreen',
    '#corePrice_mobile_feature_div .basisPrice .a-offscreen',
    '#corePriceDisplay_desktop_feature_div .a-text-price .a-offscreen',
  ]) {
    const num = parseLocalizedPrice(doc.querySelector(sel)?.textContent || '');
    if (num !== null && (price === null || num > price)) {
      listPrice = num;
      break;
    }
  }

  const availText = (doc.querySelector('#availability')?.textContent || '').toLowerCase();
  let availability: 'available' | 'out_of_stock' | 'unknown' = 'unknown';
  if (
    availText.includes('non disponibile') ||
    availText.includes('currently unavailable') ||
    availText.includes('esaurito')
  ) {
    availability = 'out_of_stock';
  } else if (
    availText.includes('disponibilità immediata') ||
    availText.includes('in stock') ||
    availText.includes('disponibile')
  ) {
    availability = 'available';
  }

  const currency = detectCurrencyBrowser(domain, rawMatched);

  if (!title && price === null) {
    return {
      ok: false,
      blocked: true,
      asin,
      url: canonicalUrl,
      domain,
      title: '',
      imageUrl,
      price: null,
      listPrice: null,
      currency,
      availability,
      error:
        'Non è stato possibile leggere automaticamente il prezzo da questa pagina Amazon. Puoi aggiungerlo manualmente per iniziare a monitorarlo.',
      fetchedAt: new Date().toISOString(),
    };
  }

  return {
    ok: true,
    asin,
    url: canonicalUrl,
    domain,
    title: title || (asin ? `Prodotto Amazon (${asin})` : 'Prodotto Amazon'),
    imageUrl,
    price,
    listPrice,
    currency,
    availability,
    fetchedAt: new Date().toISOString(),
  };
}

const productRequests=new SharedRequests<AmazonFetchResult>(2, true, true);
const productBackoff=new RequestBackoff();
export function fetchAmazonProduct(rawUrl:string,options?:{forceRefresh?:boolean;signal?:AbortSignal}):Promise<AmazonFetchResult>{
  const normalizedUrl=normalizeAmazonInputUrl(rawUrl);
  if(!normalizedUrl)return Promise.reject(new Error('Incolla un link prodotto Amazon valido.'));
  const asin=extractAmazonAsin(normalizedUrl);
  const key=asin?canonicalDomain(new URL(normalizedUrl).hostname)+':'+asin:normalizedUrl;
  return productRequests.run(key,async signal=>{
    productBackoff.assertReady(key);
    try{
      const result=await fetchAmazonProductUnshared(normalizedUrl,{...options,signal});
      productBackoff.success(key);
      return result;
    }catch(error){productBackoff.failure(key,error);throw error;}
  },options?.signal);
}
async function fetchAmazonProductUnshared(normalizedUrl:string,options?:{forceRefresh?:boolean;signal?:AbortSignal}):Promise<AmazonFetchResult>{
  // Standalone Android APK: fetch directly on-device via native bridge
  if (hasNativeAndroidFetcher() && !API_BASE_URL) {
    const { text, finalUrl } = await nativeFetchText(
      normalizedUrl,
      'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', options?.signal
    );
    return parseAmazonHtmlInBrowser(text, finalUrl);
  }

  let res: Response;
  try {
    res = await diagnosticFetch(apiUrl('/api/amazon/product'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: options?.signal,
      body: JSON.stringify({
        url: normalizedUrl,
        forceRefresh: options?.forceRefresh === true,
      }),
    });
  } catch (err) {
    if (options?.signal?.aborted) throw err;
    throw new Error('Errore di rete durante il controllo del prezzo Amazon.');
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if(!res.ok&&!contentType.includes('application/json'))throw new RequestFailure('HTTP '+res.status,res.status,res.headers.get('Retry-After')||undefined);
  if (!contentType.includes('application/json')) {
    if (hasNativeAndroidFetcher()) {
      const { text, finalUrl } = await nativeFetchText(
        normalizedUrl,
        'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', options?.signal
      );
      return parseAmazonHtmlInBrowser(text, finalUrl);
    }
    throw new Error('Il server non risponde correttamente per Amazon.');
  }

  const data = (await res.json()) as Partial<AmazonFetchResult>;
  if (!res.ok) {
    if (data.blocked) {
      return {
        ok: false,
        blocked: true,
        asin: data.asin || extractAmazonAsin(normalizedUrl) || '',
        url: data.url || normalizedUrl,
        domain: data.domain || 'amazon.it',
        title: data.title || '',
        imageUrl: data.imageUrl || '',
        price: null,
        listPrice: null,
        currency: data.currency || 'EUR',
        availability: 'unknown',
        captcha:
          data.captcha &&
          typeof data.captcha.sessionId === 'string' &&
          typeof data.captcha.imageUrl === 'string' &&
          isSafeHttpUrl(data.captcha.imageUrl)
            ? data.captcha
            : undefined,
        error:
          data.error ||
          'Amazon ha temporaneamente bloccato la lettura automatica. Puoi salvare il prodotto con un prezzo manuale.',
        fetchedAt: data.fetchedAt || new Date().toISOString(),
      };
    }
    throw new RequestFailure('HTTP '+res.status+(data.error?' · '+data.error:''),res.status,res.headers.get('Retry-After')||undefined);
  }

  return {
    ok: true,
    asin: data.asin || '',
    url: data.url || normalizedUrl,
    domain: data.domain || 'amazon.it',
    title: data.title || 'Prodotto Amazon',
    imageUrl: data.imageUrl || '',
    price: typeof data.price === 'number' && Number.isFinite(data.price) && data.price > 0 ? data.price : null,
    listPrice: typeof data.listPrice === 'number' && Number.isFinite(data.listPrice) && data.listPrice > 0 ? data.listPrice : null,
    currency: data.currency || 'EUR',
    availability: data.availability || 'unknown',
    fetchedAt: data.fetchedAt || new Date().toISOString(),
  };
}

export async function submitAmazonCaptcha(
  sessionId: string,
  answer: string,
  fallbackUrl: string
): Promise<AmazonFetchResult> {
  const res = await diagnosticFetch(apiUrl('/api/amazon/verify-captcha'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId, answer: answer.trim() }),
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    throw new Error('Risposta non valida durante la verifica Amazon.');
  }

  const data = (await res.json()) as Partial<AmazonFetchResult>;
  if (!res.ok) {
    if (data.blocked || res.status === 410 || res.status === 423) {
      return {
        ok: false,
        blocked: true,
        asin: data.asin || extractAmazonAsin(fallbackUrl) || '',
        url: data.url || fallbackUrl,
        domain: data.domain || 'amazon.it',
        title: data.title || '',
        imageUrl: data.imageUrl || '',
        price: null,
        listPrice: null,
        currency: data.currency || 'EUR',
        availability: 'unknown',
        captcha:
          data.captcha &&
          typeof data.captcha.sessionId === 'string' &&
          typeof data.captcha.imageUrl === 'string' &&
          isSafeHttpUrl(data.captcha.imageUrl)
            ? data.captcha
            : undefined,
        error: data.error || 'Codice errato o verifica scaduta.',
        fetchedAt: data.fetchedAt || new Date().toISOString(),
      };
    }
    throw new Error(data.error || 'Impossibile completare la verifica su Amazon.');
  }

  return {
    ok: true,
    asin: data.asin || '',
    url: data.url || fallbackUrl,
    domain: data.domain || 'amazon.it',
    title: data.title || 'Prodotto Amazon',
    imageUrl: data.imageUrl || '',
    price: typeof data.price === 'number' && Number.isFinite(data.price) && data.price > 0 ? data.price : null,
    listPrice: typeof data.listPrice === 'number' && Number.isFinite(data.listPrice) && data.listPrice > 0 ? data.listPrice : null,
    currency: data.currency || 'EUR',
    availability: data.availability || 'unknown',
    fetchedAt: data.fetchedAt || new Date().toISOString(),
  };
}

interface AmazonVerifyBridge {
  hasNativeAmazonVerify?: () => boolean;
  openAmazonVerification?: (reqId: string, url: string) => void;
  openExternalAmazonUrl?: (url: string) => boolean;
}

function getAmazonVerifyBridge(): AmazonVerifyBridge | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { SfogliaNative?: AmazonVerifyBridge }).SfogliaNative;
}

export function hasNativeAmazonVerify(): boolean {
  const bridge = getAmazonVerifyBridge();
  return Boolean(
    bridge &&
      typeof bridge.hasNativeAmazonVerify === 'function' &&
      bridge.hasNativeAmazonVerify() &&
      typeof bridge.openAmazonVerification === 'function'
  );
}

export function openExternalAmazonUrl(url: string): boolean {
  if (!isSafeHttpUrl(url)) return false;
  const bridge = getAmazonVerifyBridge();
  if (bridge && typeof bridge.openExternalAmazonUrl === 'function') {
    return bridge.openExternalAmazonUrl(url);
  }
  return false;
}

export type NativeAmazonVerifyOutcome =
  | { status: 'solved'; result: AmazonFetchResult }
  | { status: 'opened_external'; url: string }
  | { status: 'cancelled' }
  | { status: 'error'; error: string };

const pendingVerifyMap = new Map<
  string,
  (outcome: NativeAmazonVerifyOutcome) => void
>();

function ensureVerifyCallbackInstalled() {
  if (typeof window === 'undefined') return;
  const win = window as unknown as {
    __sfogliaAmazonVerifyCallback?: (reqId: string, payloadJson: string) => void;
  };
  if (win.__sfogliaAmazonVerifyCallback) return;
  win.__sfogliaAmazonVerifyCallback = (reqId: string, payloadJson: string) => {
    const resolver = pendingVerifyMap.get(reqId);
    if (!resolver) return;
    pendingVerifyMap.delete(reqId);
    try {
      const payload = JSON.parse(payloadJson) as {
        ok?: boolean;
        html?: string;
        finalUrl?: string;
        openedExternal?: boolean;
        cancelled?: boolean;
        url?: string;
        error?: string;
      };
      if (payload.ok && payload.html && payload.finalUrl) {
        const parsed = parseAmazonHtmlInBrowser(payload.html, payload.finalUrl);
        if (parsed.ok) {
          resolver({ status: 'solved', result: parsed });
          return;
        }
        resolver({
          status: 'error',
          error: parsed.error || 'Impossibile leggere i dati dopo la verifica.',
        });
        return;
      }
      if (payload.openedExternal) {
        resolver({ status: 'opened_external', url: payload.url || '' });
        return;
      }
      if (payload.cancelled) {
        resolver({ status: 'cancelled' });
        return;
      }
      resolver({
        status: 'error',
        error: payload.error || 'Verifica Amazon non completata.',
      });
    } catch {
      resolver({ status: 'error', error: 'Errore nella risposta della verifica.' });
    }
  };
}

let verifyReqCounter = 0;

export function openNativeAmazonVerification(
  url: string
): Promise<NativeAmazonVerifyOutcome> {
  const bridge = getAmazonVerifyBridge();
  if (!bridge?.openAmazonVerification || !isSafeHttpUrl(url)) {
    return Promise.resolve({
      status: 'error',
      error: 'Verifica integrata non disponibile su questo dispositivo.',
    });
  }
  ensureVerifyCallbackInstalled();
  verifyReqCounter += 1;
  const reqId = `amz_${Date.now().toString(36)}_${verifyReqCounter}`;
  return new Promise<NativeAmazonVerifyOutcome>((resolve) => {
    pendingVerifyMap.set(reqId, resolve);
    bridge.openAmazonVerification!(reqId, url);
  });
}
