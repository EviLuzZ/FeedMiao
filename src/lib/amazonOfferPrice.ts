/** Prefer the primary buy box; never scan recommendations or generic page prices. */
const BUY_BOXES = [
  '#corePriceDisplay_desktop_feature_div', '#corePriceDisplay_mobile_feature_div',
  '#corePrice_feature_div', '#corePrice_mobile_feature_div',
  '#apex_offerDisplay_desktop', '#apex_offerDisplay_mobile',
  '#mobile_qualifiedBuyBox', '#qualifiedBuyBox', '#newAccordionRow_0',
  '#tp_price_block_total_price_ww',
] as const;
const payable = '.priceToPay:not(.pricePerUnit):not(.a-text-price)';
const current = '.a-price:not(.a-text-price):not(.pricePerUnit):not(.basisPrice)';
export const AMAZON_PRICE_SELECTORS = [
  ...BUY_BOXES.map(box => box + ' ' + payable + ' .a-offscreen'),
  ...BUY_BOXES.map(box => box + ' ' + current + ' .a-offscreen'),
  '#priceblock_dealprice', '#priceblock_ourprice', '#priceblock_saleprice',
  '#price_inside_buybox', '#newBuyBoxPrice',
] as const;
export const AMAZON_SPLIT_PRICE_SELECTORS = [
  ...BUY_BOXES.map(box => box + ' ' + payable),
  ...BUY_BOXES.map(box => box + ' ' + current),
] as const;

/** A scraped price must contain exactly one localized monetary amount.
 * Reject ranges, installment text, per-unit prices and malformed separators. */
export function parseAmazonOfferPrice(raw: string | null | undefined): number | null {
  if (typeof raw !== 'string' || raw.length > 80) return null;
  let str = raw.trim().replace(/[\u00a0\u202f]/g, ' ');
  const currency = /^(?:US\$|CA\$|AU\$|R\$|CDN\$|EUR|USD|GBP|CAD|AUD|MXN|JPY|INR|BRL|PLN|SEK|CHF|TRY|AED|SAR|zł|kr|[€$£¥₹])\s*/i;
  const suffix = /\s*(?:US\$|CA\$|AU\$|R\$|CDN\$|EUR|USD|GBP|CAD|AUD|MXN|JPY|INR|BRL|PLN|SEK|CHF|TRY|AED|SAR|zł|kr|[€$£¥₹])$/i;
  str = str.replace(currency, '').replace(suffix, '').trim();
  // Grouped thousands may use spaces, dots or commas. Decimals: 1–2 digits only.
  if (!/^(?:\d+(?:[.,]\d{1,2})?|\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{1,3}(?: \d{3})+(?:[.,]\d{1,2})?)$/.test(str)) return null;
  const last = Math.max(str.lastIndexOf(','), str.lastIndexOf('.'));
  const decimal = last >= 0 && str.length - last - 1 <= 2;
  const normalized = decimal ? str.slice(0, last).replace(/[., ]/g, '') + '.' + str.slice(last + 1) : str.replace(/[., ]/g, '');
  const price = Number(normalized);
  return Number.isFinite(price) && price > 0 && price <= 250000 ? Math.round(price * 100) / 100 : null;
}

export function parseAmazonSplitPrice(whole: string, fraction: string): number | null {
  // A missing fractional part is not necessarily zero; do not guess from partial DOM.
  const normalizedWhole = whole.trim().replace(/[\u00a0\u202f]/g, ' ');
  if (!/^(?:\d+|\d{1,3}(?:[., ]\d{3})+)[.,]?$/.test(normalizedWhole)) return null;
  const digits = normalizedWhole.replace(/[.,\s]/g, '');
  const cents = fraction.trim();
  if (!/^\d+$/.test(digits) || !/^\d{2}$/.test(cents)) return null;
  return parseAmazonOfferPrice(digits + ',' + cents);
}
