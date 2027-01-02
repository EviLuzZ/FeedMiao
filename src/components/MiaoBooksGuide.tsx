import { useEffect, useRef, useState } from 'react';
import { ArrowDownUp, ArrowLeftRight, BookOpen, Bookmark, Hand, Type } from 'lucide-react';
import { useBackHandler } from '../lib/backNavigation';
import { completeBooksGuide } from '../lib/miaoBooks';

const steps=[
 {title:'Tocca, senza scorrere',body:'Tocca brevemente la pagina per mostrare o nascondere i comandi in basso. Durante la lettura lo schermo resta libero.',Icon:Hand},
 {title:'Leggi come preferisci',body:'Scorri verso il basso senza aprire il menu. In modalità Sfoglia, trascina a destra o sinistra per cambiare pagina.',Icon:ArrowDownUp},
 {title:'Rendi la lettura tua',body:'Apri i comandi per ingrandire il testo, scegliere il colore della pagina o aggiungere un segnalibro. Il testo si adatta alla larghezza dello schermo.',Icon:Type},
] as const;

export function MiaoBooksGuide({onClose,firstBook=false}:{onClose:()=>void;firstBook?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);
 const [step,setStep]=useState(0);
 const current=steps[step],Icon=current.Icon,last=step===steps.length-1;
 function finish(){completeBooksGuide();onClose();}
 useBackHandler(true,170,()=>{finish();return true;});
 useEffect(()=>{const modal=ref.current;if(modal&&!modal.open)modal.showModal();return()=>{if(modal?.open)modal.close();};},[]);
 return <dialog ref={ref} aria-label="Guida a MiaoBooks" onCancel={e=>{e.preventDefault();e.stopPropagation();finish();}} className="fixed inset-0 m-auto w-[calc(100%_-_32px)] max-w-sm max-h-[90dvh] overflow-y-auto rounded-3xl p-5 bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist shadow-2xl backdrop:bg-black/65">
  <header className="flex items-center gap-2 text-pal-royal dark:text-pal-amethyst"><BookOpen size={22} aria-hidden="true"/><h2 className="font-editorial text-xl font-bold">Guida a MiaoBooks</h2></header>
  <div className="mt-4 rounded-2xl bg-pal-lilac/25 dark:bg-white/5 min-h-32 flex items-center justify-center gap-4 text-pal-royal dark:text-pal-amethyst" aria-hidden="true"><Icon size={56} strokeWidth={1.5}/>{step===1&&<ArrowLeftRight size={32}/>}{step===2&&<Bookmark size={36}/>}</div>
  <div aria-live="polite" className="mt-4 space-y-2"><h3 className="font-bold text-lg">{current.title}</h3><p className="text-sm leading-relaxed text-pal-muted dark:text-pal-lilac">{current.body}</p></div>
  <div className="mt-4 flex justify-center gap-2" aria-label={'Passaggio '+(step+1)+' di '+steps.length}>{steps.map((_,i)=><span key={i} className={'h-2 rounded-full '+(step===i?'w-6 bg-pal-royal dark:bg-pal-amethyst':'w-2 bg-pal-lilac')} aria-hidden="true"/>)}</div>
  <div className="mt-5 grid grid-cols-2 gap-2"><button type="button" className="min-h-11 rounded-xl border border-pal-lilac/60 dark:border-white/15 text-sm font-medium" onClick={()=>step>0?setStep(s=>s-1):finish()}>{step===0?'Salta':'Indietro'}</button><button type="button" className="min-h-11 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm" onClick={()=>last?finish():setStep(s=>s+1)}>{last?(firstBook?'Inizia a leggere':'Fine'):'Avanti'}</button></div>
 </dialog>;
}
