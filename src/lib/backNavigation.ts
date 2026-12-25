import { useEffect, useRef } from 'react';

type BackHandler = () => boolean;

interface RegisteredEntry {
  id: number;
  priority: number;
  handler: BackHandler;
}

const entries: RegisteredEntry[] = [];
const availabilityListeners = new Set<() => void>();
let nextId = 1;
let bridgeInstalled = false;

function notifyAvailability() {
  for (const listener of availabilityListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

export function registerBackHandler(priority: number, handler: BackHandler): () => void {
  const entry: RegisteredEntry = {
    id: nextId++,
    priority,
    handler,
  };
  entries.push(entry);
  entries.sort((a, b) => b.priority - a.priority || b.id - a.id);
  notifyAvailability();

  return () => {
    const idx = entries.findIndex((e) => e.id === entry.id);
    if (idx !== -1) {
      entries.splice(idx, 1);
      notifyAvailability();
    }
  };
}

export function hasRegisteredBackHandlers(): boolean {
  return entries.length > 0;
}

export function subscribeBackHandlers(listener: () => void): () => void {
  availabilityListeners.add(listener);
  return () => {
    availabilityListeners.delete(listener);
  };
}

/**
 * Executes registered back handlers from highest priority to lowest.
 * Returns true if a view/modal consumed the back action, false if at app root.
 */
export function dispatchAppBack(): boolean {
  // Snapshot because handlers may unmount/unregister synchronously
  const snapshot = [...entries];
  for (const entry of snapshot) {
    try {
      if (entry.handler()) {
        return true;
      }
    } catch {
      // Keep walking down the stack on unexpected errors
    }
  }
  return false;
}

declare global {
  interface Window {
    __sfogliaHandleBack?: () => boolean;
  }
}

export function installGlobalBackBridge(): void {
  if (typeof window === 'undefined' || bridgeInstalled) return;
  bridgeInstalled = true;
  window.__sfogliaHandleBack = dispatchAppBack;
}

/**
 * Registers an in-app back handler while `active` is true.
 * Uses a ref for `handler` so inline callbacks stay fresh without re-subscribing.
 */
export function useBackHandler(
  active: boolean,
  priority: number,
  handler: BackHandler
): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (!active) return;
    return registerBackHandler(priority, () => handlerRef.current());
  }, [active, priority]);
}

function isNativeAndroidBridgePresent(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.FeedMiaoDesktop?.isDesktop) return false;
  return Boolean((window as unknown as { SfogliaNative?: unknown }).SfogliaNative);
}

/**
 * Keeps a single history guard entry on mobile web/PWA so system edge-swipe Back
 * navigates inside the app instead of closing/leaving the page immediately.
 * Skipped inside the Android APK because MainActivity intercepts Back natively.
 */
export function useBrowserBackNavigation(hasBackDestination: boolean): void {
  const hasGuardRef = useRef(false);
  const canGoBackRef = useRef(hasBackDestination);
  canGoBackRef.current = hasBackDestination;

  useEffect(() => {
    installGlobalBackBridge();
    if (typeof window === 'undefined' || isNativeAndroidBridgePresent()) return;

    const handlePopState = () => {
      hasGuardRef.current = false;
      const handled = dispatchAppBack();
      if (!handled) {
        return;
      }
      // Re-arm the guard on next tick if another back step remains inside the app
      window.setTimeout(() => {
        if (canGoBackRef.current && !hasGuardRef.current) {
          try {
            window.history.pushState({ __sfogliaGuard: true }, '');
            hasGuardRef.current = true;
          } catch {
            // Ignore history restrictions
          }
        }
      }, 0);
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || isNativeAndroidBridgePresent()) return;

    if (hasBackDestination && !hasGuardRef.current) {
      try {
        window.history.pushState({ __sfogliaGuard: true }, '');
        hasGuardRef.current = true;
      } catch {
        // Ignore history restrictions
      }
    }
  }, [hasBackDestination]);
}
