import { useEffect, useRef, useState, type ReactNode, type PointerEvent, type MouseEvent } from 'react';
import { Bookmark, CheckCheck, CircleDot } from 'lucide-react';
import { lockGestureAxis, swipeAction, SWIPE_THRESHOLD, MAX_SWIPE_OFFSET, LONG_PRESS_MS, type GestureAxis } from '../lib/articleGestures';

interface SwipeArticleCardProps {
  children: ReactNode;
  read: boolean;
  saved: boolean;
  onToggleRead: () => void;
  onToggleSave: () => void;
  onLongPress: () => void;
  minimal?: boolean;
  className?: string;
}
interface Gesture { id: number; x: number; y: number; axis: GestureAxis; dx: number; long: boolean }

export function SwipeArticleCard({ children, read, saved, onToggleRead, onToggleSave, onLongPress, minimal = false, className = '' }: SwipeArticleCardProps) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<Gesture | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressUntil = useRef(0);
  const actionRef = useRef(onLongPress);
  actionRef.current = onLongPress;
  const clearTimer = () => { if (timer.current !== null) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); }, []);

  function reset() { clearTimer(); start.current = null; setOffset(0); setDragging(false); }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (start.current && start.current.id !== e.pointerId) { reset(); return; }
    if (!e.isPrimary || e.pointerType === 'mouse') return;
    if ((e.target as Element).closest('[data-no-article-gesture], input, textarea, select')) return;
    suppressUntil.current = 0;
    start.current = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null, dx: 0, long: false };
    timer.current = setTimeout(() => {
      const g = start.current;
      if (!g || g.axis || g.long) return;
      g.long = true;
      suppressUntil.current = Date.now() + 1000;
      actionRef.current();
    }, LONG_PRESS_MS);
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const g = start.current;
    if (!g || g.id !== e.pointerId || g.long) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.axis) {
      g.axis = lockGestureAxis(dx, dy);
      if (!g.axis) return;
      clearTimer();
      if (g.axis === 'x') {
        // Only capture after classifying the gesture; ordinary taps keep their original target.
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* already cancelled */ }
      }
    }
    if (g.axis !== 'x') return;
    g.dx = dx;
    setDragging(true);
    setOffset(Math.max(-MAX_SWIPE_OFFSET, Math.min(MAX_SWIPE_OFFSET, dx)));
  }
  function finish(e: PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const g = start.current;
    if (!g || g.id !== e.pointerId) return;
    const action = g.long ? null : swipeAction(g.dx, g.axis, cancelled);
    if (g.long || g.axis === 'x') suppressUntil.current = Date.now() + 600;
    reset();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (action === 'read') onToggleRead();
    if (action === 'save') onToggleSave();
  }
  function click(e: MouseEvent<HTMLDivElement>) {
    if (Date.now() < suppressUntil.current && e.detail !== 0) {
      suppressUntil.current = 0;
      e.preventDefault();
      e.stopPropagation();
    }
  }
  return (
    <div className={`relative overflow-hidden touch-pan-y select-none ${minimal ? '' : 'rounded-3xl'} ${className}`}
      onPointerDown={down} onPointerMove={move} onPointerUp={e => finish(e, false)}
      onPointerCancel={e => finish(e, true)} onLostPointerCapture={e => { if (e.target === e.currentTarget) finish(e, true); }}
      onClickCapture={click}
      onContextMenu={e => {
        if ((e.target as Element).closest('[data-no-article-gesture]')) return;
        e.preventDefault();
        if (start.current?.long) return;
        reset();
        suppressUntil.current = Date.now() + 600;
        onLongPress();
      }}>
      {offset !== 0 && (
        <div aria-hidden="true" className={`absolute inset-0 flex items-center px-4 text-xs font-semibold gap-1.5 ${offset > 0 ? 'justify-start bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : 'justify-end bg-pal-lilac text-pal-royal dark:bg-pal-royal/50 dark:text-pal-mist'} ${Math.abs(offset) >= SWIPE_THRESHOLD ? 'opacity-100' : 'opacity-70'}`}>
          {offset > 0 ? <>{read ? <CircleDot className="w-4 h-4"/> : <CheckCheck className="w-4 h-4"/>}{read ? 'Non letto' : 'Letto'}</> : <>{saved ? 'Rimuovi' : 'Salva'}<Bookmark className="w-4 h-4"/></>}
        </div>
      )}
      <div className={minimal ? 'bg-white dark:bg-pal-dark-card' : ''} style={{ transform: offset ? `translateX(${offset}px)` : undefined, transition: dragging ? 'none' : 'transform 180ms ease-out' }}>
        {children}
      </div>
    </div>
  );
}
