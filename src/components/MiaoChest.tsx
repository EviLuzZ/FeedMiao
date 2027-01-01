import {useEffect,useRef,useState} from 'react';
import {Gift,Gem,Lock,Layers} from 'lucide-react';
import {AdMobSlot,canRequestRewardedTest,showRewardedCosmetic} from './AdMobSlot';
import {cardArtwork} from '../lib/miaoCardArt';
import {CARDS,COST,FRAGMENTS,LABELS,ODDS,QUANTITY,RARITIES,availableChests,blankChest,chestStorageKey,craft,grantCosmeticFrame,normalizeChest,openChest,recycle,type ChestState} from '../lib/miaoChest';

function load(key:string):ChestState{try{return normalizeChest(JSON.parse(localStorage.getItem(key)||'null'));}catch{return blankChest();}}
const box='rounded-2xl p-3 border border-pal-lilac/60 dark:border-white/10 bg-white dark:bg-pal-dark-card space-y-3';
const btn='rounded-xl border border-pal-lilac/60 dark:border-white/15 min-h-11 px-3 text-sm font-medium disabled:opacity-40';
const muted='text-xs text-pal-muted dark:text-pal-lilac';

export function MiaoAlbum({state,onRecycle}:{state:ChestState;onRecycle:(id:number)=>void}){
 return <div className={box}>
   <div className="flex items-center justify-between gap-2"><h2 className="font-editorial text-lg font-bold">MiaoAlbum</h2><strong className="text-sm tabular-nums">{CARDS.filter(c=>state.counts[c.id]>0).length}/{CARDS.length}</strong></div>
   <p className={muted}>Cyberpunk · Collezione iniziale</p>
   <div className="grid grid-cols-3 gap-x-2 gap-y-3" data-miao-card-grid>
    {CARDS.map(c=>{
      const n=state.counts[c.id]||0;
      return <div key={c.id} data-miao-card={c.id} className="min-w-0 flex flex-col gap-1">
       <div role="img" aria-label={n?c.name+', '+LABELS[c.rarity]:'Carta '+String(c.id).padStart(3,'0')+' non trovata'}
         data-miao-card-art={c.id}
         className={'relative w-full aspect-[3/5] rounded-lg overflow-hidden bg-pal-lilac/15 dark:bg-white/5 '+(state.cosmeticFrame&&n?'ring-2 ring-amber-400':'')}
         style={n?cardArtwork(c.id):undefined}>
         {n===0&&<div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-pal-lilac dark:border-white/20 text-pal-muted dark:text-pal-lilac"><Lock size={19}/><span className="text-xs tabular-nums">#{String(c.id).padStart(3,'0')}</span></div>}
       </div>
       <p data-miao-card-label className="min-h-5 w-full truncate text-center text-xs font-medium tabular-nums">{n?c.name+' ×'+n:'Non trovata'}</p>
       <button type="button" disabled={n<2} onClick={()=>onRecycle(c.id)} aria-label={'Ricicla doppione '+c.name}
        className={btn+' w-full !min-h-10 !px-1 text-[11px] flex items-center justify-center gap-1 tabular-nums'}>
        +{FRAGMENTS[c.rarity]} <Gem size={13} className="text-cyan-500"/>
       </button>
      </div>
    })}
   </div>
 </div>;
}

export function MiaoChest({level,claims,scope}:{level:number;claims:readonly string[];scope:string}){
 const key=chestStorageKey(scope);
 const [state,setState]=useState(()=>load(key)),[message,setMessage]=useState(''),[last,setLast]=useState<number[]>([]);
 const stateRef=useRef(state);
 const [rewardBusy,setRewardBusy]=useState(false),[rewardAvailable,setRewardAvailable]=useState(canRequestRewardedTest);
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{const refresh=()=>setRewardAvailable(canRequestRewardedTest());window.addEventListener('feedmiao-ads-change',refresh);return()=>window.removeEventListener('feedmiao-ads-change',refresh);},[]);
 const [day,setDay]=useState(()=>new Date().toISOString().slice(0,10));
 useEffect(()=>{
   const refresh=()=>setDay(new Date().toISOString().slice(0,10));
   const timer=setInterval(refresh,60_000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
   return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[]);
 function change(fn:(s:ChestState)=>ChestState){
   const current=stateRef.current,next=fn(current);
   if(next===current)return false;
   try{localStorage.setItem(key,JSON.stringify(next));stateRef.current=next;setState(next);setMessage('');return true;}
   catch{setMessage('Salvataggio non riuscito. Riprova.');return false;}
 }
 async function reward(){
   if(rewardBusy||stateRef.current.cosmeticFrame||!canRequestRewardedTest())return;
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
 return <div className="space-y-3">
  <div className={box}>
    <h2 className="font-editorial text-xl font-bold flex items-center gap-2"><Gift size={20}/> MiaoChest</h2>
    <p className={muted}>{pending.length} forzieri gratuiti disponibili. Accumulane altri completando sfide e livelli.</p>
    {pending.slice(0,20).map(r=><button type="button" key={r.id} className={btn+' w-full text-left'} onClick={()=>{
      const current=stateRef.current;
      if(!availableChests(current,level,claims,new Date().toISOString().slice(0,10)).some(x=>x.id===r.id))return;
      if(change(s=>openChest(s,r.id,r.rarity)))setLast(stateRef.current.opened[r.id]);
    }}>🎁 {r.label} · {LABELS[r.rarity]} · {QUANTITY[r.rarity]} {QUANTITY[r.rarity]===1?'carta':'carte'}</button>)}
    {pending.length>20&&<p className={muted}>Apri i primi 20 forzieri per vedere le altre ricompense.</p>}
    {!!last.length&&<p role="status" className="text-sm font-bold">Hai trovato: {last.map(id=>CARDS.find(c=>c.id===id)?.name).join(', ')}</p>}
    <details className={muted}><summary>Probabilità di estrazione</summary>{RARITIES.map(r=><p key={r}>{LABELS[r]}: {ODDS[r].map((n,i)=>LABELS[RARITIES[i]]+' '+n+'%').join(' · ')}</p>)}</details>
  </div>
  <MiaoAlbum state={state} onRecycle={id=>change(s=>recycle(s,id))}/>
  {CARDS.some(c=>state.counts[c.id]>0)&&<AdMobSlot placement="cards"/>}
  {!state.cosmeticFrame&&rewardAvailable&&<div className={box}>
    <h2 className="font-editorial text-lg font-bold">Bonus cosmetico</h2>
    <p className={muted}>Video dimostrativo facoltativo per sbloccare la cornice dorata. Non modifica le probabilità o i forzieri gratuiti.</p>
    <button type="button" className={btn+' w-full'} disabled={rewardBusy} onClick={()=>void reward()}>{rewardBusy?'Caricamento…':'Guarda video e sblocca cornice'}</button>
  </div>}
  <div className={box}><h2 className="font-editorial text-lg font-bold flex items-center gap-2"><Layers size={19}/> MiaoCraft · {state.fragments} <Gem size={16} className="text-cyan-500"/></h2>
    <p className={muted}>Ricicla i doppioni per creare le carte mancanti.</p>
    {RARITIES.map(r=><button type="button" key={r} className={btn+' w-full'} disabled={state.fragments<COST[r]||!CARDS.some(c=>c.rarity===r&&!state.counts[c.id])} onClick={()=>change(s=>craft(s,r))}>Crea carta {LABELS[r].toLowerCase()} · {COST[r]} frammenti</button>)}
  </div>
  <p className={muted+' text-center'}>Album e frammenti sono salvati su questo dispositivo per il profilo attivo. Nessun acquisto reale.</p>
  {message&&<p role="status" className="text-sm">{message}</p>}
 </div>;
}
