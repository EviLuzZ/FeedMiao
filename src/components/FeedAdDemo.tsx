import {useState} from 'react';
import {ArrowUpRight,Info,MapPinned,X} from 'lucide-react';

/** Non-monetised design rehearsal. No SDK, advertiser, tracking or external request. */
export function FeedAdDemo({slot}:{slot:number}){
  const [detail,setDetail]=useState(false);
  return <aside aria-label="Pubblicità dimostrativa" data-feed-ad-slot={slot} data-no-article-gesture className="col-span-full rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/65 dark:border-pal-amethyst/25 p-2.5 space-y-1.5">
    <div className="flex items-center justify-between gap-2 text-[10px] leading-tight text-pal-muted dark:text-pal-lilac">
      <span>Pubblicità · Demo</span>
      <button type="button" onClick={()=>setDetail(v=>!v)} aria-label={detail?'Chiudi informazioni sull’annuncio':'Informazioni sull’annuncio'} aria-expanded={detail} className="flex items-center justify-center w-8 h-8 -my-1 rounded-lg text-pal-muted dark:text-pal-lilac">{detail?<X className="w-4 h-4"/>:<Info className="w-4 h-4"/>}</button>
    </div>
    <div className="flex gap-2.5 items-center">
      <div className="min-w-0 flex-1">
        <p className="text-[15px] leading-snug font-semibold text-pal-deep dark:text-pal-mist">Il prossimo viaggio ti aspetta</p>
        <p className="text-xs leading-snug text-pal-muted dark:text-pal-lilac">Scopri una nuova destinazione.</p>
        <button type="button" onClick={()=>setDetail(v=>!v)} aria-expanded={detail} className="inline-flex items-center gap-1 min-h-9 text-xs font-semibold text-pal-royal dark:text-pal-amethyst">Scopri di più <ArrowUpRight className="w-3.5 h-3.5"/></button>
      </div>
      <span aria-hidden="true" className="w-[76px] h-[60px] rounded-xl shrink-0 bg-pal-lilac/50 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst flex items-center justify-center"><MapPinned className="w-8 h-8" strokeWidth={1.6}/></span>
    </div>
    {detail&&<p role="status" className="rounded-lg bg-pal-lilac/20 dark:bg-pal-amethyst/10 p-2 text-xs text-pal-muted dark:text-pal-lilac">È un annuncio fittizio per verificare la grafica. Nessun inserzionista, tracciamento o collegamento pubblicitario.</p>}
  </aside>;
}
