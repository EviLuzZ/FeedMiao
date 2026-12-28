import type { AmazonProduct } from './amazon';

/** A product can be deleted/re-added, manually edited, or updated by the native worker while fetch runs. */
export function isAmazonRefreshTargetCurrent(
  requested: AmazonProduct,
  current: AmazonProduct | undefined,
): boolean {
  return !!current && current.id === requested.id && current.url === requested.url &&
    current.addedAt === requested.addedAt && current.lastCheckedAt === requested.lastCheckedAt &&
    current.currentPrice === requested.currentPrice;
}

/** Never promote observations older than the current product or its most recent reading. */
export function isAmazonObservationCurrent(
  product: AmazonProduct | undefined,
  recordedAt: string,
): boolean {
  if (!product) return false;
  const observed = Date.parse(recordedAt);
  if (!Number.isFinite(observed)) return false;
  const added = Date.parse(product.addedAt);
  const last = product.lastCheckedAt ? Date.parse(product.lastCheckedAt) : NaN;
  return (!Number.isFinite(added) || observed >= added) && (!Number.isFinite(last) || observed >= last);
}
