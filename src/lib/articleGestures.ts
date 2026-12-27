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

export type ArticleGestureAction = 'read' | 'save';
export interface GesturePreferences {
  enabled: boolean;
  inverted: boolean;
  haptic: boolean;
}
export const DEFAULT_GESTURE_PREFS: Readonly<GesturePreferences> = Object.freeze({
  enabled: true, inverted: false, haptic: false,
});
const GESTURE_PREFS_KEY = 'feedmiao_article_gesture_prefs_v1';
const GESTURE_TUTORIAL_KEY = 'feedmiao_gesture_tutorial_seen_v1';

export function sanitizeGesturePreferences(raw: unknown): GesturePreferences {
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : DEFAULT_GESTURE_PREFS.enabled,
    inverted: typeof value.inverted === 'boolean' ? value.inverted : DEFAULT_GESTURE_PREFS.inverted,
    haptic: typeof value.haptic === 'boolean' ? value.haptic : DEFAULT_GESTURE_PREFS.haptic,
  };
}
export function loadGesturePreferences(): GesturePreferences {
  try { return sanitizeGesturePreferences(JSON.parse(window.localStorage.getItem(GESTURE_PREFS_KEY) ?? '{}')); }
  catch { return sanitizeGesturePreferences(null); }
}
export function saveGesturePreferences(prefs: GesturePreferences): void {
  try { window.localStorage.setItem(GESTURE_PREFS_KEY, JSON.stringify(sanitizeGesturePreferences(prefs))); }
  catch { /* local storage unavailable */ }
}
export function gestureActionForDirection(direction: 'right' | 'left', inverted = false): ArticleGestureAction {
  return (direction === 'right') !== inverted ? 'read' : 'save';
}
export function configuredSwipeAction(dx: number, axis: GestureAxis, cancelled: boolean, prefs: GesturePreferences): ArticleGestureAction | null {
  if (!prefs.enabled || !swipeAction(dx, axis, cancelled)) return null;
  return gestureActionForDirection(dx > 0 ? 'right' : 'left', prefs.inverted);
}
export function hasSeenGestureTutorial(): boolean {
  try { return window.localStorage.getItem(GESTURE_TUTORIAL_KEY) === '1'; }
  catch { return false; }
}
export function markGestureTutorialSeen(): void {
  try { window.localStorage.setItem(GESTURE_TUTORIAL_KEY, '1'); }
  catch { /* local storage unavailable */ }
}
export function shouldOfferGestureTutorial(options: { seen: boolean; enabled: boolean; touch: boolean; view: string; blocked: boolean }): boolean {
  return !options.seen && options.enabled && options.touch && !options.blocked &&
    (options.view === 'today' || options.view === 'feed');
}
export function isTouchGestureDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as { SfogliaNative?: unknown; FeedMiaoDesktop?: { isDesktop?: boolean } };
  if (win.FeedMiaoDesktop?.isDesktop) return false;
  return Boolean(win.SfogliaNative || window.matchMedia?.('(pointer: coarse)').matches ||
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0));
}

/** Best-effort confirmation, never interrupts the reading action. Android respects system haptic settings. */
export function confirmArticleGesture(enabled: boolean): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const native = (window as unknown as { SfogliaNative?: { confirmArticleGesture?: () => void } }).SfogliaNative;
    if (typeof native?.confirmArticleGesture === 'function') { native.confirmArticleGesture(); return; }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(12);
  } catch { /* unavailable / system disabled */ }
}
