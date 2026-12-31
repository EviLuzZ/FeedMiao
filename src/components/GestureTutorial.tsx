import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, CheckCheck, CircleCheck, Copy, Ellipsis, EyeOff, Hand, Newspaper, Share2, ExternalLink } from 'lucide-react';
import { SwipeArticleCard } from './SwipeArticleCard';
import { useBackHandler } from '../lib/backNavigation';
import { gestureActionForDirection, type GesturePreferences } from '../lib/articleGestures';

interface Props { preferences: GesturePreferences; onClose: () => void }

export function GestureTutorial({ preferences, onClose }: Props) {
  const [step, setStep] = useState(0);
  const [practiced, setPracticed] = useState(false);
  const [read, setRead] = useState(false);
  const [saved, setSaved] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const expected = step === 2 ? 'hold' : gestureActionForDirection(step === 0 ? 'right' : 'left', preferences.inverted);
  const title = expected === 'hold' ? 'Scopri le azioni rapide' : expected === 'read' ? 'Segna come letto' : 'Salva un articolo';
  const description = step === 2 ? 'Tieni premuta la scheda per mezzo secondo.' : `Scorri la scheda verso ${step === 0 ? 'destra' : 'sinistra'}.`;

  useBackHandler(true, 125, () => { onClose(); return true; });
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = oldOverflow;
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  const practice = (action: 'read' | 'save' | 'hold') => {
    if (action !== expected || practiced) return;
    if (action === 'read') setRead(true);
    if (action === 'save') setSaved(true);
    setPracticed(true);
  };
  const advance = (next: number) => {
    setStep(next); setPracticed(false); setRead(false); setSaved(false);
  };

  return (
    <div className="fixed inset-0 z-[80] bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4 safe-px" data-no-pull-refresh>
      <div role="dialog" aria-modal="true" aria-labelledby="gesture-tutorial-title" ref={panel} tabIndex={-1}
        onKeyDown={e => {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
          if (e.key === 'Tab') {
            const elements = panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled)');
            if (!elements?.length) return;
            const first = elements[0], last = elements[elements.length-1];
            if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) { e.preventDefault(); first.focus(); }
          }
        }}
        className="w-full max-w-[420px] max-h-[85dvh] overflow-y-auto rounded-3xl bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist shadow-2xl p-5 space-y-4 outline-none">
        <div className="flex items-center justify-between gap-3">
          <span className="w-11 h-11 flex items-center justify-center rounded-xl bg-pal-lilac/40 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst"><Hand className="w-6 h-6"/></span>
          <div className="flex items-center gap-2">
            {step > 0 && <button type="button" aria-label="Passaggio precedente" onClick={() => advance(step-1)} className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-pal-muted dark:text-pal-lilac"><ArrowLeft className="w-5 h-5"/></button>}
            <button type="button" onClick={onClose} className="min-h-[44px] px-3 text-sm text-pal-muted dark:text-pal-lilac font-medium">Salta</button>
          </div>
        </div>
        <div>
          <h2 id="gesture-tutorial-title" className="font-editorial text-[23px] font-semibold tracking-tight leading-tight">{title}</h2>
          <p className="mt-1.5 text-sm text-pal-muted dark:text-pal-lilac/90">{description}</p>
        </div>
        <div className="rounded-2xl bg-pal-mist dark:bg-pal-dark-bg p-2.5 space-y-3">
          <SwipeArticleCard key={step} allowMouse preferences={{...preferences,enabled:true}} read={read} saved={saved}
            onToggleRead={() => practice('read')} onToggleSave={() => practice('save')} onLongPress={() => practice('hold')}>
            <article className="rounded-2xl border border-pal-lilac/60 dark:border-white/[0.08] bg-white dark:bg-pal-dark-card p-3.5 flex items-center gap-3">
              <span className="flex items-center justify-center w-12 h-12 shrink-0 rounded-xl bg-pal-lilac/35 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst"><Newspaper className="w-6 h-6"/></span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-pal-muted dark:text-pal-lilac/80">Articolo di esempio</p>
                <p className="font-semibold text-sm leading-snug mt-1">Le notizie della giornata</p>
              </div>
              {read ? <CheckCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-300 shrink-0"/> : saved ? <Bookmark className="w-5 h-5 text-pal-royal dark:text-pal-amethyst fill-current shrink-0"/> : <Ellipsis className="w-5 h-5 text-pal-muted dark:text-pal-lilac shrink-0"/>}
            </article>
          </SwipeArticleCard>
          <div className="flex items-center justify-center gap-2 min-h-[28px] text-sm font-semibold text-pal-royal dark:text-pal-amethyst" aria-live="polite">
            {practiced ? <><CircleCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-300"/> Gesto riuscito!</> : step===2 ? <><Hand className="w-5 h-5"/> Tieni premuto</> : step===0 ? <>Scorri a destra <ArrowRight className="w-5 h-5 motion-safe:animate-pulse"/></> : <><ArrowLeft className="w-5 h-5 motion-safe:animate-pulse"/> Scorri a sinistra</>}
          </div>
          {step === 2 && <div className="rounded-xl bg-white dark:bg-pal-dark-card p-2 grid grid-cols-2 gap-2 text-[11px] text-pal-muted dark:text-pal-lilac">
            <span className="flex items-center gap-1.5 px-1"><Share2 className="w-4 h-4 shrink-0"/> Condividi</span>
            <span className="flex items-center gap-1.5 px-1"><Copy className="w-4 h-4 shrink-0"/> Copia link</span>
            <span className="flex items-center gap-1.5 px-1"><ExternalLink className="w-4 h-4 shrink-0"/> Apri nel browser</span>
            <span className="flex items-center gap-1.5 px-1"><EyeOff className="w-4 h-4 shrink-0"/> Nascondi</span>
          </div>}
          {!practiced && <button type="button" onClick={() => practice(expected)} className="block mx-auto min-h-[36px] px-3 text-xs font-medium text-pal-muted dark:text-pal-lilac hover:underline">Simula gesto</button>}
        </div>
        <div aria-label={`Passaggio ${step+1} di 3`} className="flex items-center justify-center gap-1.5">
          {[0,1,2].map(n => <span key={n} aria-hidden="true" className={`h-1.5 rounded-full transition-all ${n===step?'w-6 bg-pal-royal dark:bg-pal-amethyst':'w-1.5 bg-pal-lilac dark:bg-white/20'}`}/>)}
        </div>
        <button type="button" onClick={() => step === 2 ? onClose() : advance(step+1)} className="w-full min-h-[48px] rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm">{step===2?'Inizia a leggere':'Avanti'}</button>
        <p className="text-center text-[11px] text-pal-muted dark:text-pal-lilac/80">Puoi rivederlo da Opzioni → Aspetto e lettura → Lettura.</p>
      </div>
    </div>
  );
}

/** Two independent swipe exercises on mock articles; never writes article data. */
export function GestureOverview({preferences}:{preferences:GesturePreferences}){
 const [done,setDone]=useState<Record<string,boolean>>({});
 return <div className="space-y-3"><p className="text-sm text-pal-muted dark:text-pal-lilac">Scorri le schede di prova per imparare le azioni rapide.</p>{(['right','left'] as const).map(direction=>{
  const action=gestureActionForDirection(direction,preferences.inverted);
  const practice=(value:'read'|'save')=>{if(value===action)setDone(prev=>({...prev,[direction]:true}));};
  const Icon=action==='read'?CheckCheck:Bookmark;const Arrow=direction==='right'?ArrowRight:ArrowLeft;
  return <section key={direction} className="space-y-1 rounded-xl border border-pal-lilac/60 p-2">
    <SwipeArticleCard allowMouse preferences={{...preferences,enabled:true}} read={action==='read'&&!!done[direction]} saved={action==='save'&&!!done[direction]} onToggleRead={()=>practice('read')} onToggleSave={()=>practice('save')} onLongPress={()=>{}}>
      <div className="bg-white dark:bg-pal-dark-card rounded-xl border border-pal-lilac/50 p-3 flex items-center gap-3"><Newspaper className="w-7 h-7 shrink-0 text-pal-muted"/><span className="flex-1 text-xs font-medium">Articolo di esempio</span><Arrow className="w-5 h-5 motion-safe:animate-pulse text-pal-royal dark:text-pal-amethyst"/><Icon className={'w-5 h-5 '+(action==='read'?'text-emerald-600 dark:text-emerald-300':'text-pal-royal dark:text-pal-amethyst')}/></div>
    </SwipeArticleCard><p className="text-xs font-semibold px-1" aria-live="polite">{done[direction]?'Gesto riuscito!':`Verso ${direction==='right'?'destra':'sinistra'} · ${action==='read'?'Segna come letto':'Salva articolo'}`}</p>
  </section>;
 })}<p className="text-xs text-pal-muted dark:text-pal-lilac">Puoi invertire o disattivare le gesture dalle Opzioni. Tieni premuto un articolo per le altre azioni.</p></div>;
}
