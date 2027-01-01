import {AdMobSlot,canRequestRewardedTest,showRewardedCosmetic} from './AdMobSlot';
import {useEffect,useState} from 'react';
import {CARDS,COST,FRAGMENTS,LABELS,ODDS,QUANTITY,RARITIES,availableChests,blankChest,craft,grantCosmeticFrame,openChest,recycle,toggleSupporter,type ChestState} from '../lib/miaoChest';
const KEY='feedmiao-beta-chest-v1';
function load():ChestState{try{const s=JSON.parse(localStorage.getItem(KEY)||'null');if(s&&s.opened&&s.counts&&Array.isArray(s.crafts)&&Array.isArray(s.supporterMonths)&&Number.isSafeInteger(s.fragments)&&s.fragments>=0)return s;}catch{}return blankChest();}
const box='rounded-2xl p-3 border border-pal-lilac/60 dark:border-white/10 bg-white dark:bg-pal-dark-card space-y-3';
const btn='rounded-xl border border-pal-lilac/60 min-h-11 px-3 text-sm font-medium disabled:opacity-40';
export function MiaoChestBeta({level,claims}:{level:number;claims:readonly string[]}){
 const [state,setState]=useState(load),[message,setMessage]=useState(''),[last,setLast]=useState<number[]>([]);
 const [rewardBusy,setRewardBusy]=useState(false),[rewardAvailable,setRewardAvailable]=useState(canRequestRewardedTest);
 useEffect(()=>{const refresh=()=>setRewardAvailable(canRequestRewardedTest());window.addEventListener('feedmiao-ads-change',refresh);return()=>window.removeEventListener('feedmiao-ads-change',refresh);},[]);
 async function reward(){if(rewardBusy||state.supporter||state.cosmeticFrame)return;setRewardBusy(true);try{const earned=await showRewardedCosmetic();if(!earned){setMessage('Video non completato o non disponibile. Il forziere gratuito non cambia.');return;}const next=grantCosmeticFrame(load(),true);localStorage.setItem(KEY,JSON.stringify(next));setState(next);setMessage(next.cosmeticFrame?'Cornice dorata sbloccata!':'Bonus non disponibile.');}catch{setMessage('Video o salvataggio non disponibile. Riprova.');}finally{setRewardBusy(false);}}
 const [day,setDay]=useState(()=>new Date().toISOString().slice(0,10));
 useEffect(()=>{const refresh=()=>setDay(new Date().toISOString().slice(0,10));window.addEventListener('focus',refresh);return()=>window.removeEventListener('focus',refresh);},[]);
 function change(fn:(s:ChestState)=>ChestState){const next=fn(state);try{localStorage.setItem(KEY,JSON.stringify(next));setState(next);setMessage('');return true;}catch{setMessage('Salvataggio non riuscito. Riprova.');return false;}}
 const pending=availableChests(state,level,claims,day);
 return <div className="space-y-3">
 <div className={box}><h2 className="font-editorial text-xl font-bold">MiaoChest</h2><p className="text-xs">Beta locale: premi di prova, nessun acquisto reale. {pending.length} forzieri disponibili.</p>
 {pending.map(r=><button key={r.id} className={btn+' w-full text-left'} onClick={()=>{const next=openChest(state,r.id,r.rarity);if(change(()=>next))setLast(next.opened[r.id]);}}>🎁 {r.label} · {LABELS[r.rarity]} · {QUANTITY[r.rarity]} carte</button>)}
 {!!last.length&&<p role="status" className="text-sm font-bold">Hai trovato: {last.map(id=>CARDS.find(c=>c.id===id)?.name).join(', ')}</p>}
 <details className="text-xs"><summary>Probabilità di estrazione</summary>{RARITIES.map(r=><p key={r}>{LABELS[r]}: {ODDS[r].map((n,i)=>LABELS[RARITIES[i]]+' '+n+'%').join(' · ')}</p>)}</details>
 </div>
 <div className={box}><h2 className="font-editorial text-lg font-bold">MiaoAlbum · {CARDS.filter(c=>state.counts[c.id]>0).length}/10</h2><p className="text-xs">10 carte Cyberpunk di prova; collezione definitiva da 100 in preparazione.</p><div className="grid grid-cols-3 gap-2">{CARDS.map(c=>{const n=state.counts[c.id]||0;return <div key={c.id} className="min-w-0"><div role="img" aria-label={n?c.name:'Carta non trovata'} className={'aspect-[3/5] rounded-lg border border-pal-lilac/60 '+(!n?'bg-pal-lilac/20':state.cosmeticFrame?'ring-2 ring-amber-400':'')} style={n?{backgroundImage:'url(/miaocards/cyberpunk-preview.webp)',backgroundSize:'524% 209%',backgroundPosition:((c.id-1)%5*25)+'% '+(c.id<=5?'0':'100')+'%'}:{}}/>{n>0?<><p className="text-xs truncate">{c.name} ×{n}</p><button disabled={n<2} onClick={()=>change(s=>recycle(s,c.id))} className={btn+' w-full !min-h-8 !px-1 text-[10px]'}>+{FRAGMENTS[c.rarity]} 💎</button></>:<p className="text-xs">#{String(c.id).padStart(3,'0')}</p>}</div>})}</div></div>
 {CARDS.some(c=>state.counts[c.id]>0)&&<AdMobSlot placement="cards"/>}
 {!state.supporter&&!state.cosmeticFrame&&<div className={box}><h2 className="font-editorial text-lg font-bold">Bonus cosmetico</h2><p className="text-xs">Guarda volontariamente un video di test completo per sbloccare la cornice dorata dell’album. Non modifica il forziere giornaliero e non è trasferibile.</p><button type="button" className={btn+' w-full'} disabled={!rewardAvailable||rewardBusy} onClick={()=>void reward()}>{rewardBusy?'Caricamento…':'Guarda video e sblocca cornice'}</button>{!rewardAvailable&&<p className="text-xs">Disponibile su Android con gli annunci di test attivati.</p>}</div>}
 <div className={box}><h2 className="font-editorial text-lg font-bold">MiaoCraft · {state.fragments} 💎</h2>{RARITIES.map(r=><button key={r} className={btn+' w-full'} disabled={state.fragments<COST[r]||!CARDS.some(c=>c.rarity===r&&!state.counts[c.id])} onClick={()=>change(s=>craft(s,r))}>Crea carta {LABELS[r].toLowerCase()} · {COST[r]} frammenti</button>)}</div>
 <div className={box}><h2 className="font-editorial text-lg font-bold">MiaoSupporter · 0,99 €/mese (simulazione)</h2><p className="text-xs">2 rari, 2 epici, 1 leggendario. Una sola consegna dimostrativa al mese. Nessun costo e nessun acquisto.</p><label className="flex items-center gap-2"><input type="checkbox" checked={state.supporter} onChange={e=>{if(change(s=>toggleSupporter(s,e.target.checked,day.slice(0,7))))window.dispatchEvent(new Event('feedmiao-ads-change'));}}/> Simula Supporter senza pubblicità</label></div>
 {message&&<p role="alert">{message}</p>}
 </div>;
}
