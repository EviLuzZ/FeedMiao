import type { ReactNode } from 'react';
import { AppIcon } from './FeedMiaoLogo';

/** One visual baseline for every main navigation destination. */
export function MainSectionHeader({ title, actions, showIcon = true }: {
  title: string;
  actions?: ReactNode;
  showIcon?: boolean;
}) {
  return (
    <header data-main-section-header className="flex items-center justify-between gap-2 min-h-[48px] min-w-0">
      <div className="flex items-center gap-2.5 min-w-0">
        {showIcon && <AppIcon width={44} height={44} className="w-11 h-11 shrink-0 select-none" />}
        <h1 className="font-editorial text-[32px] sm:text-[36px] font-bold leading-none tracking-tight text-pal-deep dark:text-white truncate">{title}</h1>
      </div>
      {actions && <div className="flex items-center gap-1 shrink-0">{actions}</div>}
    </header>
  );
}
