import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Check,ChevronDown,Folder,X} from 'lucide-react';
import {useBackHandler} from '../lib/backNavigation';

export const sectionTabsClass='fm-source-tabs grid grid-cols-4 gap-0.5 p-0.5 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/50 dark:border-white/10';
export function sectionTabClass(active:boolean){
  return 'relative flex items-center justify-center flex-wrap gap-1 min-h-11 px-0.5 rounded-lg text-xs font-semibold min-w-0 transition-colors '+(active?'fm-nav-selected bg-pal-lilac text-pal-deep dark:bg-pal-amethyst dark:text-pal-dark-bg':'text-pal-muted dark:text-pal-lilac hover:bg-pal-lilac/30');
}
export const sectionFilterClass='min-h-11 rounded-xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/10 text-pal-royal dark:text-pal-amethyst flex items-center justify-center gap-1.5';
export const sectionIconClass='fm-section-action w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-pal-royal dark:text-pal-amethyst hover:bg-pal-lilac/25 dark:hover:bg-white/[0.06]';
export type PickerItem={id:string;label:string};
export type PickerGroup={label:string;items:readonly PickerItem[]};
export function SectionPicker({label,title,selected,groups,onChange,allLabel='Tutti',icon}:{label:string;title:string;selected:string;groups:readonly PickerGroup[];onChange:(id:string)=>void;allLabel?:string;icon?:ReactNode}){
 const [open,setOpen]=useState(false);
 const trigger=useRef<HTMLButtonElement>(null),panel=useRef<HTMLDivElement>(null);
 const close=()=>setOpen(false);
 useBackHandler(open,120,()=>{close();return true;});
 useEffect(()=>{if(!open)return;const old=document.body.style.overflow;document.body.style.overflow='hidden';panel.current?.focus();return()=>{document.body.style.overflow=old;trigger.current?.focus()};},[open]);
 const item=(id:string,name:string)=> <button key={id} type="button" aria-pressed={selected===id} className={'min-h-11 w-full rounded-xl flex items-center gap-2 text-left px-3 text-sm '+(selected===id?'bg-pal-lilac/50 dark:bg-pal-amethyst/20 text-pal-royal dark:text-pal-amethyst font-semibold':'hover:bg-pal-lilac/25 text-pal-deep dark:text-pal-mist')} onClick={()=>{onChange(id);close();}}><span className="flex-1 break-words">{name}</span>{selected===id&&<Check className="w-5 h-5 shrink-0"/>}</button>;
 return <><button ref={trigger} type="button" aria-label={title+': '+label} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)} className={sectionFilterClass+' flex-1 min-w-0 px-3 justify-start text-sm'}>{icon??<Folder className="w-4 h-4 shrink-0"/>}<span className="flex-1 text-left truncate text-pal-deep dark:text-pal-mist">{label}</span><ChevronDown className="w-4 h-4 shrink-0"/></button>
 {open&&<div className="fixed inset-0 z-[85] bg-black/45 flex items-end sm:items-center justify-center p-3" data-no-pull-refresh onClick={close}><div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();close();}if(e.key==='Tab'){const b=panel.current?.querySelectorAll<HTMLButtonElement>('button');if(!b?.length)return;const first=b[0],last=b[b.length-1];if(e.shiftKey&&(document.activeElement===first||document.activeElement===panel.current)){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}}} className="w-full max-w-[440px] max-h-[85dvh] overflow-y-auto rounded-3xl bg-white dark:bg-pal-dark-card p-4 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-2 outline-none"><header className="flex items-center justify-between gap-2"><h2 className="font-editorial text-xl font-bold">{title}</h2><button className={sectionIconClass} aria-label="Chiudi" type="button" onClick={close}><X className="w-5 h-5"/></button></header>{item('all',allLabel)}{groups.filter(g=>g.items.length).map(g=><section key={g.label} className="border-t border-pal-lilac/50 pt-2"><h3 className="px-3 py-1 text-xs font-semibold text-pal-muted dark:text-pal-lilac">{g.label}</h3>{g.items.map(i=>item(i.id,i.label))}</section>)}</div></div>}</>;
}
