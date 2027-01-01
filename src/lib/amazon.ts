import { isSafeHttpUrl } from '../types/feed';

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
  retryAt?: string;
}

export interface AmazonProductStatus {
  productId: string;
  checking: boolean;
  ok?: boolean;
  blocked?: boolean;
  error?: string;
  retryAt?: string;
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
