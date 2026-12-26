import { useRef, useState, type ReactNode } from 'react';
import { Bookmark, CheckCheck, CircleDot } from 'lucide-react';

interface SwipeArticleCardProps {
  children: ReactNode;
  read: boolean;
  saved: boolean;
  onToggleRead: () => void;
  onToggleSave: () => void;
  minimal?: boolean;
}

const SWIPE_THRESHOLD = 72;
const MAX_OFFSET = 104;

export function SwipeArticleCard({
  children,
  read,
  saved,
  onToggleRead,
  onToggleSave,
  minimal = false,
}: SwipeArticleCardProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startRef = useRef<{ x: number; y: number; locked: 'x' | 'y' | null } | null>(null);
  const didSwipeRef = useRef(false);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    startRef.current = { x: t.clientX, y: t.clientY, locked: null };
    didSwipeRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = startRef.current;
    if (!start || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (!start.locked) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      start.locked = Math.abs(dx) > Math.abs(dy) * 1.25 ? 'x' : 'y';
    }
    if (start.locked !== 'x') return;

    didSwipeRef.current = true;
    if (!dragging) setDragging(true);
    const clamped = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, dx));
    setOffsetX(clamped);
  };

  const handleTouchEnd = () => {
    const finalOffset = offsetX;
    startRef.current = null;
    setDragging(false);
    setOffsetX(0);

    if (finalOffset >= SWIPE_THRESHOLD) {
      onToggleRead();
    } else if (finalOffset <= -SWIPE_THRESHOLD) {
      onToggleSave();
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (didSwipeRef.current) {
      e.preventDefault();
      e.stopPropagation();
      didSwipeRef.current = false;
    }
  };

  const rightActive = offsetX >= SWIPE_THRESHOLD;
  const leftActive = offsetX <= -SWIPE_THRESHOLD;

  return (
    <div
      className={`relative overflow-hidden ${minimal ? '' : 'rounded-2xl'}`}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onClickCapture={handleClickCapture}
    >
      {offsetX > 4 && (
        <div
          aria-hidden="true"
          className={`absolute inset-y-0 left-0 flex items-center pl-4 pr-8 transition-colors ${
            rightActive
              ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg'
              : 'bg-pal-lilac/35 text-pal-deep dark:bg-pal-amethyst/20 dark:text-pal-mist'
          }`}
          style={{ width: `${Math.min(MAX_OFFSET + 20, Math.abs(offsetX) + 16)}px` }}
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap">
            {read ? <CircleDot className="w-4 h-4" /> : <CheckCheck className="w-4 h-4" />}
            <span>{read ? 'Non letto' : 'Letto'}</span>
          </span>
        </div>
      )}

      {offsetX < -4 && (
        <div
          aria-hidden="true"
          className={`absolute inset-y-0 right-0 flex items-center justify-end pr-4 pl-8 transition-colors ${
            leftActive
              ? 'bg-pal-royal text-pal-mist dark:bg-pal-amethyst dark:text-pal-dark-bg'
              : 'bg-pal-lilac/35 text-pal-deep dark:bg-pal-amethyst/20 dark:text-pal-mist'
          }`}
          style={{ width: `${Math.min(MAX_OFFSET + 20, Math.abs(offsetX) + 16)}px` }}
        >
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap">
            <span>{saved ? 'Rimuovi' : 'Salva'}</span>
            <Bookmark className={`w-4 h-4 ${saved ? '' : 'fill-current'}`} />
          </span>
        </div>
      )}

      <div
        style={{
          transform: offsetX !== 0 ? `translateX(${offsetX}px)` : undefined,
          transition: dragging ? 'none' : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {children}
      </div>
    </div>
  );
}
