import type { ReactNode } from 'react';
import { APP_NAME } from '../lib/appInfo';
import { AppIcon } from './FeedMiaoLogo';

const mascotAssets:Record<string,string>={Feed:'feed',Seguiti:'seguiti',Salvati:'salvati',Avvisi:'avvisi',Opzioni:'opzioni',MiaoQuest:'miaoquest'};
/** One visual baseline for every main navigation destination. */
export function MainSectionHeader({ title, actions, leading, showIcon = true, compact = false }: {
  title: string;
  actions?: ReactNode;
  leading?: ReactNode;
  showIcon?: boolean;
  compact?: boolean;
}) {
  const mascot=mascotAssets[title];
  return (
    <header data-main-section-header className={(compact?"relative ":"")+"fm-main-header flex flex-wrap items-center justify-between gap-x-2 gap-y-1 min-h-[48px] min-w-0"}>
      <div className={compact?"flex items-center gap-2 min-w-0":"flex items-center gap-2.5 min-w-0"}>
        {leading ?? (showIcon && (mascot ? <span className="fm-miaoicon w-11 h-11 rounded-full bg-pal-lilac/50 dark:bg-pal-amethyst/25 shrink-0 flex items-center justify-center"><img width={44} height={44} src={'/miaoicons/'+mascot+'.webp'} alt="" className="w-full h-full object-contain"/></span> : <AppIcon alt={APP_NAME} width={44} height={44} className="w-11 h-11 shrink-0 select-none" />))}
        <h1 className={`font-editorial ${compact?"text-[28px] sm:text-[32px]":"text-[32px] sm:text-[36px]"} font-bold leading-[1.3] py-[2px] tracking-tight text-pal-deep dark:text-white min-w-0 wrap-break-word overflow-visible`}>{title}</h1>
      </div>
      {actions && <div className="fm-section-actions ml-auto flex flex-wrap items-center gap-1 max-w-full">{actions}</div>}
    </header>
  );
}
