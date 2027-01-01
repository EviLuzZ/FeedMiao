import {useEffect,useState} from 'react';
import {Egg,Lock} from 'lucide-react';
import {MIAO_CARDS,RARITY_LABEL,canOpenEgg,openDailyEgg,readCards,seasonKey,seasonLabel,type CardsState,type CardDefinition,type Rarity} from '../lib/miaoCards';
const cardClass='rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/10 p-4 space-y-3';
const rarityStyle:Record<Rarity,string>={common:'border-pal-lilac/70 dark:border-white/15',rare:'border-sky-500/60 bg-sky-500/[0.05]',legendary:'border-amber-500/70 bg-amber-500/[0.07]'};
export function MiaoCardsView(){
 const [state,setState]=useState<CardsState|null>(null),[now,setNow]=useState(()=>new Date()),[archive,setArchive]=useState(''),[notice,setNotice]=useState(''),[revealed,setRevealed]=useState<CardDefinition|null>(null);
 useEffect(()=>{
  const load=()=>{setNow(new Date());try{setState(readCards(localStorage));setNotice('');}catch{setState(null);setNotice('Album non disponibile. Riprova senza cancellare i dati.');}};
  load();document.addEventListener('visibilitychange',load);window.addEventListener('storage',load);
  const timer=window.setInterval(()=>setNow(new Date()),60000);
  return()=>{document.removeEventListener('visibilitychange',load);window.removeEventListener('storage',load);window.clearInterval(timer);};
 },[]);
 const current=seasonKey(now),selected=archive||current,counts=state?.albums[selected]??{},owned=MIAO_CARDS.filter(c=>!!counts[c.id]).length,available=!!state&&canOpenEgg(state,now);
 function open(){
  try{const result=openDailyEgg(localStorage);setState(result.state);setRevealed(result.card);if(result.card)setArchive('');setNow(new Date());setNotice(result.card?'Nuova carta: '+result.card.name:'Hai già aperto l’uovo di oggi.');}
  catch{setNotice('Impossibile salvare la carta. Nessuna ricompensa mostrata.');}
 }
 return <div className="space-y-3">
  <section className={cardClass}><div className="flex items-center justify-between gap-2"><h2 className="font-editorial text-xl font-bold">MiaoCards</h2><Egg className="text-pal-royal dark:text-pal-amethyst"/></div>
   <p className="text-sm text-pal-muted dark:text-pal-lilac">Apri un uovo gratuito al giorno e colleziona le MiaoIcons. Le stagioni durano tre mesi; gli album passati restano disponibili.</p>
   <button type="button" className="min-h-12 w-full rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold disabled:opacity-45" disabled={!available} onClick={open}>{available?'Apri l’uovo di oggi':state?'Uovo già aperto oggi':'Album in caricamento'}</button>
   {revealed&&<div className={'flex items-center gap-3 p-3 border rounded-2xl '+rarityStyle[revealed.rarity]}><img alt="" src={'/miaoavatars/'+revealed.id+'.webp'} className="w-16 h-16 object-contain"/><div><strong>{revealed.name}</strong><p className="text-sm">{RARITY_LABEL[revealed.rarity]}</p></div></div>}
   {notice&&<p role="status" className="text-sm">{notice}</p>}
   <details className="text-xs text-pal-muted dark:text-pal-lilac"><summary>Probabilità e regole</summary><p className="pt-2">Comune 82% · Rara 16% · Leggendaria 2%. Le carte possono essere duplicate. Reset a mezzanotte UTC. Test locale senza acquisti o valore monetario.</p></details>
  </section>
  <section className={cardClass}><div className="flex items-center justify-between gap-2"><h2 className="font-editorial text-lg font-bold">Album</h2><strong>{owned}/{MIAO_CARDS.length}</strong></div>
   <label className="block text-xs text-pal-muted dark:text-pal-lilac">Stagione<select className="block w-full bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist min-h-11 border border-pal-lilac/60 rounded-xl px-2 mt-1" value={selected} onChange={e=>setArchive(e.target.value===current?'':e.target.value)}>{Array.from(new Set([current,...Object.keys(state?.albums??{})])).sort().reverse().map(k=><option key={k} value={k}>{seasonLabel(k)}</option>)}</select></label>
   <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">{MIAO_CARDS.map(c=><div key={c.id} className={'relative min-w-0 rounded-xl border p-2 text-center space-y-1 '+rarityStyle[c.rarity]}>{counts[c.id]?<img src={'/miaoavatars/'+c.id+'.webp'} alt="" loading="lazy" className="w-full aspect-square object-contain"/>:<div className="w-full aspect-square grid place-items-center text-pal-muted dark:text-pal-lilac"><Lock size={24}/></div>}<p className="text-xs break-words leading-tight font-semibold">{counts[c.id]?c.name:'Non scoperta'}</p><p className="text-[10px]">{RARITY_LABEL[c.rarity]}{counts[c.id]?' · ×'+counts[c.id]:''}</p></div>)}</div>
   <p className="text-xs text-pal-muted dark:text-pal-lilac">Prima collezione sperimentale: MiaoIcons originali. Dati salvati solo su questo dispositivo.</p>
  </section>
 </div>;
}
