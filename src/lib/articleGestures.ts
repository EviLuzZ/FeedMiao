export const SWIPE_THRESHOLD = 72;
export const MAX_SWIPE_OFFSET = 112;
export const LONG_PRESS_MS = 500;
export const GESTURE_SLOP = 10;
export type GestureAxis = 'x' | 'y' | null;
export function lockGestureAxis(dx: number, dy: number): GestureAxis {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < GESTURE_SLOP) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.25 ? 'x' : 'y';
}
export function swipeAction(dx: number, axis: GestureAxis, cancelled = false): 'read' | 'save' | null {
  if (cancelled || axis !== 'x') return null;
  return dx >= SWIPE_THRESHOLD ? 'read' : dx <= -SWIPE_THRESHOLD ? 'save' : null;
}

const HIDDEN_KEY = 'feedmiao_hidden_article_keys_v1';
export function sanitizeHiddenKeys(raw: unknown): string[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((v): v is string => typeof v === 'string' && v.length > 0 && v.length <= 4200))].slice(-2000) : [];
}
export function loadHiddenArticleKeys(): string[] {
  try { return sanitizeHiddenKeys(JSON.parse(window.localStorage.getItem(HIDDEN_KEY) ?? '[]')); } catch { return []; }
}
export function saveHiddenArticleKeys(keys: readonly string[]) {
  try { window.localStorage.setItem(HIDDEN_KEY, JSON.stringify(sanitizeHiddenKeys(keys))); } catch { /* unavailable */ }
}
