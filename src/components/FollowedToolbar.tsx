import { useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { EllipsisVertical, Plus, RefreshCw, type LucideIcon } from 'lucide-react';
import { createPortal } from 'react-dom';
import { FollowedHubContext } from './FollowedHubContext';
import { useBackHandler } from '../lib/backNavigation';

export const FOLLOWED_ICON_BUTTON = 'inline-flex items-center justify-center min-h-[44px] w-[44px] shrink-0 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/80 dark:border-pal-amethyst/30 text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/50 disabled:opacity-50 transition-colors';

export const FOLLOWED_COMPACT_BUTTON = "relative inline-flex items-center justify-center min-h-[44px] w-[44px] shrink-0 rounded-xl text-pal-royal dark:text-pal-lilac hover:bg-pal-lilac/35 dark:hover:bg-pal-royal/35 transition-colors";

export interface FollowedAction {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
}

export function FollowedActionMenu({ actions, compact = false }: { actions: readonly FollowedAction[]; compact?:boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); trigger.current?.focus(); };

  useBackHandler(open, 85, () => { close(); return true; });
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  return (
    <div ref={root} className="shrink-0 flex" onKeyDown={event => {
      if (open && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
    }} onBlur={event => {
      if (open && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button ref={trigger} type="button" className={compact?FOLLOWED_COMPACT_BUTTON:FOLLOWED_ICON_BUTTON}
        aria-label="Altre azioni" title="Altre azioni" aria-expanded={open} aria-controls={id}
        onClick={() => open ? close() : setOpen(true)}>
        <EllipsisVertical className="w-5 h-5" aria-hidden="true" />
        {actions.some(a=>a.loading)&&<span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-pal-amethyst" aria-hidden="true" />}
      </button>
      <div id={id} hidden={!open} role="group" aria-label="Altre azioni" className={open ? 'absolute z-30 right-0 top-full mt-1 w-max max-w-full max-h-[60vh] overflow-y-auto rounded-xl border border-pal-lilac/80 dark:border-pal-amethyst/30 bg-white dark:bg-pal-dark-card shadow-lg p-1' : 'hidden'}>
        {actions.map(({ label, icon: Icon, onClick, disabled, loading }) => (
          <button key={label} type="button" aria-label={label} disabled={disabled||loading} onClick={() => { close(); onClick(); }}
            className="flex items-center gap-2 min-h-[44px] w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-pal-deep dark:text-pal-mist hover:bg-pal-lilac/30 dark:hover:bg-pal-royal/40 focus-visible:ring-2 focus-visible:ring-pal-amethyst disabled:opacity-50">
            <Icon className={`w-4 h-4 shrink-0 text-pal-royal dark:text-pal-lilac ${loading?"animate-spin":""}`} aria-hidden="true" />
            <span className="break-words min-w-0">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

interface FollowedToolbarProps {
  search?: ReactNode;
  refresh: { label: string; onClick: () => void; disabled?: boolean; loading?: boolean };
  add: { label: string; onClick: () => void };
  actions?: readonly FollowedAction[];
}

/** Shared source toolbar: a single row of controls; search expands below it. */
export function FollowedToolbar({ search, refresh, add, actions = [] }: FollowedToolbarProps) {
  const hub=useContext(FollowedHubContext);
  if(hub) return hub.actions ? createPortal(
    <div data-followed-toolbar data-no-pull-refresh className="flex items-center gap-0.5 shrink-0">
      {search}
      <button type="button" onClick={add.onClick} aria-label={add.label} title={add.label}
        className="inline-flex items-center justify-center min-h-[44px] w-[44px] shrink-0 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg transition-colors">
        <Plus className="w-5 h-5" aria-hidden="true" />
      </button>
      <FollowedActionMenu compact actions={[{...refresh,icon:RefreshCw},...actions]} />
    </div>,hub.actions) : null;
  return (
    <div data-followed-toolbar className="relative flex flex-wrap items-stretch gap-1.5 min-w-0 w-full">
      {search}
      <button type="button" className={FOLLOWED_ICON_BUTTON} onClick={refresh.onClick}
        disabled={refresh.disabled || refresh.loading} aria-label={refresh.label} title={refresh.label}>
        <RefreshCw className={'w-4 h-4 ' + (refresh.loading ? 'animate-spin' : '')} aria-hidden="true" />
      </button>
      <button type="button" onClick={add.onClick} aria-label={add.label}
        className="flex flex-1 min-w-0 items-center justify-center gap-1.5 min-h-[44px] px-2 py-1 rounded-xl bg-pal-royal hover:bg-pal-deep dark:bg-pal-amethyst dark:hover:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold leading-tight transition-colors">
        <Plus className="w-4 h-4 shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{add.label}</span>
      </button>
      {actions.length > 0 && <FollowedActionMenu actions={actions} />}
    </div>
  );
}
