import {useEffect,useRef} from 'react';
import {CheckCheck,EyeOff,X} from 'lucide-react';
import {FEED_DENSITY_OPTIONS,saveFeedDensity,type FeedDensity} from '../lib/settingsPrefs';
import type {FeedOrder} from '../lib/feedViewPrefs';
import {useBackHandler} from '../lib/backNavigation';

export const FEED_ORDER_LABELS:Record<FeedOrder,string>={recent:'Più recenti',unread:'Prima i non letti',source:'Fonte A–Z'};
interface Props {
  unreadOnly:boolean;onToggleUnreadOnly:()=>void;
  swipedReadCount:number;onRestoreSwipedRead:()=>void;
  order:FeedOrder; onChangeOrder:(order:FeedOrder)=>void; density:FeedDensity;
  groupDuplicates:boolean; onToggleGroupDuplicates:()=>void;
  unreadCount:number; onMarkAllRead:()=>void; hiddenCount:number; onRestoreHidden:()=>void; onClose:()=>void;
}
export function FeedFilterSheet(p:Props){
  const panel=useRef<HTMLDialogElement>(null);
  useBackHandler(true,110,()=>{p.onClose();return true;});
  useEffect(()=>{
    const dialog=panel.current;
    if(!dialog)return;
    const previous=document.activeElement as HTMLElement|null;
    dialog.showModal();
    return ()=>{dialog.close();if(previous?.isConnected)previous.focus({preventScroll:true});};
  },[]);
  const selectClass='min-h-[44px] max-w-full rounded-xl border border-pal-lilac/60 bg-pal-mist dark:bg-pal-dark-bg dark:border-white/10 px-2 text-sm';
  return <dialog ref={panel} aria-labelledby="feed-filter-heading" onCancel={e=>{e.preventDefault();p.onClose();}}
    onClick={e=>{if(e.target===panel.current)p.onClose();}}
    className="fixed inset-x-0 bottom-0 top-auto sm:inset-0 sm:m-auto m-0 w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist p-0 backdrop:bg-black/45">
    <div className="p-5 space-y-3 pb-[calc(20px+env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between gap-2"><h2 id="feed-filter-heading" className="font-editorial text-xl font-bold">Filtri e visualizzazione</h2><button className="min-w-[44px] min-h-[44px] flex items-center justify-center" type="button" onClick={p.onClose} aria-label="Chiudi filtri"><X className="w-5 h-5"/></button></div>
      <label className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">Ordina per<select value={p.order} onChange={e=>p.onChangeOrder(e.target.value as FeedOrder)} className={selectClass}>{Object.entries(FEED_ORDER_LABELS).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <label className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">Visualizzazione<select value={p.density} onChange={e=>saveFeedDensity(e.target.value as FeedDensity)} className={selectClass}>{FEED_DENSITY_OPTIONS.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label>
      <label className="min-h-[44px] flex items-center justify-between gap-2 text-sm font-medium">Solo non letti<input type="checkbox" className="w-5 h-5 accent-pal-royal dark:accent-pal-amethyst" checked={p.unreadOnly} onChange={p.onToggleUnreadOnly}/></label>
      <label className="min-h-[44px] flex items-center justify-between gap-2 text-sm font-medium">Raggruppa simili<input type="checkbox" className="w-5 h-5 accent-pal-royal dark:accent-pal-amethyst" checked={p.groupDuplicates} onChange={p.onToggleGroupDuplicates}/></label>
      <div className="border-t border-pal-lilac/50 dark:border-white/10 pt-2 space-y-1">
        <button type="button" disabled={!p.unreadCount} onClick={()=>{p.onMarkAllRead();p.onClose();}} className="w-full min-h-[44px] flex items-center gap-2 text-left text-sm text-pal-royal dark:text-pal-amethyst disabled:opacity-45"><CheckCheck className="w-5 h-5 shrink-0"/> Segna come lette le notizie filtrate ({p.unreadCount})</button>
        {p.swipedReadCount>0&&<button type="button" onClick={()=>{p.onRestoreSwipedRead();p.onClose();}} className="w-full min-h-[44px] flex items-center gap-2 text-left text-sm text-pal-royal dark:text-pal-amethyst"><CheckCheck className="w-5 h-5 shrink-0"/> Rivedi articoli segnati come letti ({p.swipedReadCount})</button>}
        <button type="button" disabled={!p.hiddenCount} onClick={()=>{p.onRestoreHidden();p.onClose();}} className="w-full min-h-[44px] flex items-center gap-2 text-left text-sm text-pal-royal dark:text-pal-amethyst disabled:opacity-45"><EyeOff className="w-5 h-5 shrink-0"/> Ripristina articoli nascosti ({p.hiddenCount})</button>
      </div>
      <button type="button" onClick={p.onClose} className="w-full min-h-[48px] rounded-xl font-semibold bg-pal-royal text-white dark:bg-pal-amethyst dark:text-pal-dark-bg">Mostra risultati</button>
    </div>
  </dialog>;
}
