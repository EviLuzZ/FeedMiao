import {useEffect,useRef,useState} from 'react';
import {Gift,Lock,ChevronDown,X} from 'lucide-react';
import {AdMobSlot,canRequestRewardedTest,showRewardedCosmetic} from './AdMobSlot';
import {useBackHandler} from '../lib/backNavigation';
import {cardArtwork} from '../lib/miaoCardArt';
import {CARDS,CARD_CATEGORIES,CHEST_COST,COIN_VALUE,LABELS,ODDS,QUANTITY,RARITIES,availableChests,blankChest,chestStorageKey,grantCosmeticFrame,normalizeChest,openChest,purchaseChest,recycle,type ChestState,type Rarity} from '../lib/miaoChest';

function load(key:string):ChestState{try{return normalizeChest(JSON.parse(localStorage.getItem(key)||'null'));}catch{return blankChest();}}
const box='rounded-2xl p-3 border border-pal-lilac/60 dark:border-white/10 bg-white dark:bg-pal-dark-card space-y-3';
const btn='rounded-xl border border-pal-lilac/60 dark:border-white/15 min-h-11 px-3 text-sm font-medium disabled:opacity-40';
const muted='text-xs text-pal-muted dark:text-pal-lilac';

// A gold coin carries the official, transparent FeedMiao mark.
function MiaoCoin({size=18}:{size?:number}){
 return <span aria-hidden="true" className="inline-flex items-center justify-center shrink-0 rounded-full border border-amber-700 bg-gradient-to-br from-amber-100 via-yellow-400 to-amber-600 shadow-sm" style={{width:size,height:size}}><img src="/brand/logo-light.webp" alt="" className="w-[72%] h-[72%] object-contain"/></span>;
}

export function MiaoAlbum({state,onRecycle}:{state:ChestState;onRecycle:(id:number)=>void}){
 const [selected,setSelected]=useState<number|null>(null);
 const dialogRef=useRef<HTMLDialogElement>(null);
 const preview=selected===null?undefined:CARDS.find(c=>c.id===selected&&state.counts[c.id]>0);
 const closePreview=()=>{dialogRef.current?.close();setSelected(null);};
 useBackHandler(!!preview,140,()=>{closePreview();return true;});
 useEffect(()=>{const modal=dialogRef.current;if(preview&&modal&&!modal.open)modal.showModal();},[preview]);
 return <div className={box}>
   <div className="flex items-center justify-between gap-2"><h2 className="font-editorial text-lg font-bold">MiaoAlbum</h2><strong className="text-sm tabular-nums">{CARDS.filter(c=>state.counts[c.id]>0).length}/{CARDS.length}</strong></div>
   {CARD_CATEGORIES.map((category,index)=>{
    const cards=CARDS.filter(c=>c.category===category.id).sort((a,b)=>a.number-b.number);
    return <details key={category.id} open={index===0} data-miao-category={category.id} className="group border-t border-pal-lilac/60 dark:border-white/10">
     <summary className="flex items-center justify-between gap-2 min-h-11 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
      <span className="font-editorial text-base font-semibold">{category.label}</span>
      <span className="ml-auto text-sm tabular-nums" data-miao-category-count>{cards.filter(c=>state.counts[c.id]>0).length}/{cards.length}</span>
      <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-pal-muted dark:text-pal-lilac group-open:rotate-180"/>
     </summary>
     <div className="grid grid-cols-3 gap-x-2 gap-y-3 pb-3 pt-1" data-miao-card-grid>
    {cards.map(c=>{
      const n=state.counts[c.id]||0;
      return <div key={c.id} data-miao-card={c.id} className="min-w-0 flex flex-col gap-1">
       <button type="button" disabled={!n} onClick={()=>setSelected(c.id)} aria-label={n?'Ingrandisci '+c.name+', '+LABELS[c.rarity]:'Carta '+String(c.number).padStart(3,'0')+' non trovata'}
         data-miao-card-art={c.id}
         className={'relative w-full aspect-[1/2] rounded-lg overflow-hidden bg-pal-lilac/15 dark:bg-white/5 '+(state.cosmeticFrame&&n?'ring-2 ring-amber-400':'')}
         style={n?cardArtwork(c.id):undefined}>
         {n===0&&<div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-pal-lilac dark:border-white/20 text-pal-muted dark:text-pal-lilac"><Lock size={19}/><span className="text-xs tabular-nums">#{String(c.number).padStart(3,'0')}</span></div>}
       </button>
       <p data-miao-card-label className="min-h-5 w-full truncate text-center text-xs font-medium tabular-nums">{n?c.name+' ×'+n:'Non trovata'}</p>
       <button type="button" disabled={n<2} onClick={()=>onRecycle(c.id)} aria-label={'Ricicla doppione '+c.name}
        className={btn+' w-full !min-h-10 !px-1 text-[11px] flex items-center justify-center gap-1 tabular-nums'}>
        +{COIN_VALUE[c.rarity]} <MiaoCoin size={13}/>
       </button>
      </div>
    })}
     </div>
    </details>
   })}
   {preview&&<dialog ref={dialogRef} aria-label={'Anteprima '+preview.name} onCancel={e=>{e.preventDefault();closePreview();}} onClose={()=>setSelected(null)} onClick={e=>{if(e.target===e.currentTarget)closePreview();}} className="fixed inset-0 m-auto max-h-[92dvh] w-fit max-w-[94vw] overflow-auto rounded-2xl bg-white dark:bg-pal-dark-card text-pal-deep dark:text-pal-mist p-3 backdrop:bg-black/75" data-no-pull-refresh>
    <div className="flex items-center justify-between gap-3 mb-2"><strong>{String(preview.number).padStart(3,'0')} · {preview.name}</strong><button type="button" aria-label="Chiudi anteprima" onClick={closePreview} className="w-11 h-11 flex items-center justify-center"><X size={22}/></button></div>
    <div role="img" aria-label={preview.name+', '+LABELS[preview.rarity]} data-miao-card-preview className="mx-auto w-[min(76vw,38dvh,340px)] aspect-[1/2] rounded-lg" style={cardArtwork(preview.id)}/>
   </dialog>}
 </div>;
}

const chestName:Record<Rarity,string>={common:'Comune',rare:'Raro',epic:'Epico',legendary:'Leggendario'};
export function MiaoChestShop({coins,onPurchase}:{coins:number;onPurchase:(rarity:Rarity)=>void}){
 const [selected,setSelected]=useState<Rarity|null>(null);
 return <section className="space-y-2" aria-label="Forzieri da acquistare">
  <h3 className="font-editorial text-base font-bold">Forzieri da acquistare</h3>
  <p className={muted}>Usa i MiaoCoins ottenuti riciclando i doppioni.</p>
  <div className="grid grid-cols-2 gap-2" data-miao-chest-shop>{RARITIES.map(r=><div key={r} className="min-w-0 flex flex-col items-center text-center gap-1 rounded-xl p-2 border border-pal-lilac/60 dark:border-white/10 bg-pal-lilac/10 dark:bg-white/[0.03]">
   <img src={'/miaochests/'+r+'.webp'} alt="" width={320} height={320} loading="lazy" decoding="async" className="w-full max-w-[180px] aspect-square object-contain"/>
   <strong className="text-sm break-words">{chestName[r]}</strong>
   <span className={muted}>{QUANTITY[r]} {QUANTITY[r]===1?'carta':'carte'}</span>
   {selected===r?<div className="w-full flex flex-col gap-1">
    <button type="button" disabled={coins<CHEST_COST[r]} aria-label={'Conferma acquisto '+chestName[r]} className={btn+' w-full bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg'} onClick={()=>{if(coins>=CHEST_COST[r])onPurchase(r);setSelected(null);}}>Conferma · {CHEST_COST[r]}</button>
    <button type="button" className="text-xs min-h-9 w-full text-pal-muted dark:text-pal-lilac" onClick={()=>setSelected(null)}>Annulla</button>
   </div>:<button type="button" aria-label={'Acquista forziere '+chestName[r]+' · '+CHEST_COST[r]+' MiaoCoins'} disabled={coins<CHEST_COST[r]} className={btn+' w-full flex justify-center items-center gap-2 bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg'} onClick={()=>setSelected(r)}><MiaoCoin size={18}/>{CHEST_COST[r]}</button>}
  </div>)}</div>
 </section>;
}
type ChestSandbox={state:ChestState;commit:(state:ChestState)=>void};
export function MiaoChest({level,claims,scope,sandbox}:{level:number;claims:readonly string[];scope:string;sandbox?:ChestSandbox}){
 const key=chestStorageKey(scope),testMode=!!sandbox;
 const [localState,setLocalState]=useState(()=>testMode?blankChest():load(key)),[message,setMessage]=useState(''),[last,setLast]=useState<number[]>([]);
 const state=sandbox?.state??localState;
 const stateRef=useRef(state);
 useEffect(()=>{stateRef.current=state;},[state]);
 const [rewardBusy,setRewardBusy]=useState(false),[rewardAvailable,setRewardAvailable]=useState(()=>!testMode&&canRequestRewardedTest());
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{if(testMode)return;const refresh=()=>setRewardAvailable(canRequestRewardedTest());window.addEventListener('feedmiao-ads-change',refresh);return()=>window.removeEventListener('feedmiao-ads-change',refresh);},[testMode]);
 const [day,setDay]=useState(()=>new Date().toISOString().slice(0,10));
 useEffect(()=>{
   const refresh=()=>setDay(new Date().toISOString().slice(0,10));
   const timer=setInterval(refresh,60_000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
   return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[]);
 function change(fn:(s:ChestState)=>ChestState){
   const current=stateRef.current,next=fn(current);
   if(next===current)return false;
   try{if(sandbox){sandbox.commit(next);}else{localStorage.setItem(key,JSON.stringify(next));setLocalState(next);}stateRef.current=next;setMessage('');return true;}
   catch{setMessage('Salvataggio non riuscito. Riprova.');return false;}
 }
 async function reward(){
   if(testMode||rewardBusy||stateRef.current.cosmeticFrame||!canRequestRewardedTest())return;
   setRewardBusy(true);
   try{
     const earned=await showRewardedCosmetic();
     if(!mounted.current)return;
     if(!earned){setMessage('Video non completato o non disponibile. Il forziere gratuito non cambia.');return;}
     if(change(s=>grantCosmeticFrame(s,true)))setMessage('Cornice dorata sbloccata!');
   }catch{if(mounted.current)setMessage('Video o salvataggio non disponibile. Riprova.');}
   finally{if(mounted.current)setRewardBusy(false);}
 }
 const pending=availableChests(state,level,claims,day);
 const openFree=(r:typeof pending[number])=>{
  const current=stateRef.current;
  if(!availableChests(current,level,claims,new Date().toISOString().slice(0,10)).some(x=>x.id===r.id))return;
  if(change(s=>openChest(s,r.id,r.rarity)))setLast(stateRef.current.opened[r.id]);
 };
 const buy=(rarity:Rarity)=>{
  const previous=stateRef.current;
  if(change(s=>purchaseChest(s,rarity))){
   const id=Object.keys(stateRef.current.opened).find(id=>!Object.hasOwn(previous.opened,id));
   if(id)setLast(stateRef.current.opened[id]);
  }
 };
 const freeButton=(r:typeof pending[number])=><button type="button" key={r.id} className={btn+' w-full text-left flex items-center gap-2'} onClick={()=>openFree(r)}>
  <img src={'/miaochests/'+r.rarity+'.webp'} alt="" width={44} height={44} className="w-11 h-11 object-contain shrink-0"/><span className="flex-1 min-w-0">{r.label}<span className={muted+' block'}>{chestName[r.rarity]} · {QUANTITY[r.rarity]} {QUANTITY[r.rarity]===1?'carta':'carte'}</span></span><span className="text-xs font-semibold text-pal-royal dark:text-pal-amethyst">Apri</span>
 </button>;
 return <div className="space-y-3">
  <div className={box}>
    <div className="flex items-center justify-between gap-2"><h2 className="font-editorial text-xl font-bold flex items-center gap-2"><Gift size={20}/> MiaoChest</h2><strong aria-label={state.coins+' MiaoCoins'} className="rounded-xl border border-pal-lilac/60 dark:border-white/15 flex items-center gap-1.5 px-2.5 py-1.5 text-sm tabular-nums"><MiaoCoin size={18}/>{state.coins}</strong></div>
    <p className={muted}>{pending.length} forzieri gratuiti disponibili. Accumulane altri completando sfide e livelli.</p>
    {pending[0]&&freeButton(pending[0])}
    {pending.length>1&&<details className="space-y-2"><summary className="cursor-pointer text-sm text-pal-royal dark:text-pal-amethyst">Altri forzieri gratuiti ({pending.length-1})</summary>{pending.slice(1,20).map(freeButton)}{pending.length>20&&<p className={muted}>Apri i primi 20 forzieri per vedere le altre ricompense.</p>}</details>}
    <MiaoChestShop coins={state.coins} onPurchase={buy}/>
    {!!last.length&&<p role="status" className="text-sm font-bold">Hai trovato: {last.map(id=>CARDS.find(c=>c.id===id)?.name).join(', ')}</p>}
    <details className={muted}><summary>Probabilità di estrazione</summary>{RARITIES.map(r=><p key={r}>{chestName[r]}: {ODDS[r].map((n,i)=>LABELS[RARITIES[i]]+' '+n+'%').join(' · ')}</p>)}</details>
  </div>
  <MiaoAlbum state={state} onRecycle={id=>change(s=>recycle(s,id))}/>
  {!testMode&&CARDS.some(c=>state.counts[c.id]>0)&&<AdMobSlot placement="cards"/>}
  {!testMode&&!state.cosmeticFrame&&rewardAvailable&&<div className={box}>
    <h2 className="font-editorial text-lg font-bold">Bonus cosmetico</h2>
    <p className={muted}>Video dimostrativo facoltativo per sbloccare la cornice dorata. Non modifica le probabilità o i forzieri gratuiti.</p>
    <button type="button" className={btn+' w-full'} disabled={rewardBusy} onClick={()=>void reward()}>{rewardBusy?'Caricamento…':'Guarda video e sblocca cornice'}</button>
  </div>}
  <p className={muted+' text-center'}>{testMode?'Album e MiaoCoins di prova: nessun salvataggio o acquisto reale.':'Album e MiaoCoins sono salvati su questo dispositivo per il profilo attivo. Nessun acquisto reale.'}</p>
  {message&&<p role="status" className="text-sm">{message}</p>}
 </div>;
}
