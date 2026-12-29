import { useEffect, useRef, useState } from 'react';

interface UsePullToRefreshOptions {
  enabled: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  threshold?: number;
  maxPull?: number;
}

interface PullToRefreshState {
  pullDistance: number;
  isPulling: boolean;
  isTriggered: boolean;
  progress: number;
}

function isInteractiveScrollTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [role=dialog], [data-no-pull-refresh]')) {
    return true;
  }
  // Ignore gestures starting inside a scrollable horizontal container (e.g. category filter bar)
  let el: Element | null = target;
  while (el && el !== document.body) {
    const style = window.getComputedStyle(el);
    if (
      (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
      el.scrollWidth > el.clientWidth + 4
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

export function usePullToRefresh({
  enabled,
  isRefreshing,
  onRefresh,
  threshold = 60,
  maxPull = 96,
}: UsePullToRefreshOptions): PullToRefreshState {
  const [pullDistance, setPullDistance] = useState(0);
  const [isPulling, setIsPulling] = useState(false);

  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;
  const isRefreshingRef = useRef(isRefreshing);
  isRefreshingRef.current = isRefreshing;

  const startYRef = useRef<number | null>(null);
  const startXRef = useRef<number | null>(null);
  const distanceRef = useRef(0);
  const lockedRef = useRef(false);
  const initiatedRefreshRef = useRef(false);
  const releaseTimerRef=useRef<ReturnType<typeof setTimeout>|null>(null);
  const frameRef=useRef<number|null>(null);

  // Release hold once the refresh finishes
  useEffect(() => {
    if (!isRefreshing && initiatedRefreshRef.current) {
      initiatedRefreshRef.current = false;
      if(releaseTimerRef.current!==null){clearTimeout(releaseTimerRef.current);releaseTimerRef.current=null;}
      distanceRef.current = 0;
      setPullDistance(0);
      setIsPulling(false);
    }
  }, [isRefreshing]);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      initiatedRefreshRef.current=false;
      startYRef.current = null;
      startXRef.current = null;
      lockedRef.current = false;
      distanceRef.current = 0;
      setPullDistance(0);
      setIsPulling(false);
      return;
    }

    const cancelFrame=()=>{if(frameRef.current!==null){window.cancelAnimationFrame(frameRef.current);frameRef.current=null;}};
    const updateDistance=(value:number)=>{distanceRef.current=value; if(frameRef.current===null)frameRef.current=window.requestAnimationFrame(()=>{frameRef.current=null;setPullDistance(distanceRef.current);});};
    const resetGesture = () => {
      cancelFrame();
      startYRef.current = null;
      startXRef.current = null;
      lockedRef.current = false;
      setIsPulling(false);
      if (!initiatedRefreshRef.current) {
        distanceRef.current = 0;
        setPullDistance(0);
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (isRefreshingRef.current || e.touches.length !== 1) return;
      if (window.scrollY > 2) return;
      if (isInteractiveScrollTarget(e.target)) return;

      startYRef.current = e.touches[0].clientY;
      startXRef.current = e.touches[0].clientX;
      lockedRef.current = false;
      distanceRef.current = 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (startYRef.current === null || startXRef.current === null) return;
      if (isRefreshingRef.current || e.touches.length !== 1) {
        resetGesture();
        return;
      }

      const dy = e.touches[0].clientY - startYRef.current;
      const dx = e.touches[0].clientX - startXRef.current;

      if (!lockedRef.current) {
        if (window.scrollY > 2) {
          resetGesture();
          return;
        }
        // Cancel if user scrolls upward or drags horizontally
        if (dy < -4 || (Math.abs(dx) > 10 && Math.abs(dx) >= Math.abs(dy))) {
          resetGesture();
          return;
        }
        if (dy > 8 && dy > Math.abs(dx) * 1.25) {
          lockedRef.current = true;
          setIsPulling(true);
        } else {
          return;
        }
      }

      if (dy <= 0) {
        updateDistance(0);
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      const dampened = Math.min(maxPull, dy * 0.48);
      updateDistance(dampened);
    };

    const handleTouchEnd = () => {
      if (startYRef.current === null) return;
      cancelFrame();
      const pulled = distanceRef.current;
      const wasLocked = lockedRef.current;

      startYRef.current = null;
      startXRef.current = null;
      lockedRef.current = false;
      setIsPulling(false);

      if (wasLocked && pulled >= threshold && !isRefreshingRef.current) {
        initiatedRefreshRef.current = true;
        distanceRef.current = 52;
        setPullDistance(52);
        onRefreshRef.current();
        // A no-op/coalesced refresh may never flip isRefreshing. Do not leave a stuck indicator.
        if(releaseTimerRef.current!==null)clearTimeout(releaseTimerRef.current);
        releaseTimerRef.current=setTimeout(()=>{releaseTimerRef.current=null;if(!isRefreshingRef.current){initiatedRefreshRef.current=false;distanceRef.current=0;setPullDistance(0);}},250);
      } else {
        distanceRef.current = 0;
        setPullDistance(0);
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', resetGesture, { passive: true });

    return () => {
      cancelFrame();
      if(releaseTimerRef.current!==null){clearTimeout(releaseTimerRef.current);releaseTimerRef.current=null;}
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', resetGesture);
    };
  }, [enabled, threshold, maxPull]);

  const progress = Math.min(1, pullDistance / threshold);
  return {
    pullDistance,
    isPulling,
    isTriggered: pullDistance >= threshold,
    progress,
  };
}
