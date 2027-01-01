import {canFetchEditorialFeed} from '../lib/editorialRegistry';
import {useEffect,useRef,useState} from 'react';
import {Check,ChevronDown,Minus,Newspaper,Cpu,FlaskConical,LayoutGrid,Loader2,ArrowRight} from 'lucide-react';
import {STARTER_GROUPS,starterFeedsFor,toggleStarterGroup,prepareStarterSelection,type StarterFeedInput} from '../lib/starterFeeds';
import {fetchBatchFeeds} from '../lib/clientRss';
import {SourceFavicon} from './ArticleImage';
const icons={news:Newspaper,tech:Cpu,science:FlaskConical,other:LayoutGrid};
const primary='w-full min-h-12 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm flex items-center justify-center gap-2';
export function StarterFeedPicker({onAdd,onContinue}:{onAdd:(feeds:StarterFeedInput[])=>void;onContinue?:()=>void}){
  const [selected,setSelected]=useState<string[]>([]),[opened,setOpened]=useState<string[]>([]);
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const pending=useRef<AbortController|null>(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  const count=selected.length;
  async function submit(){
    if(busy)return;
    if(!count){onContinue?.();return;}
    setNotice('');setBusy(true);
    const controller=new AbortController();pending.current=controller;
    try{
      const {verified,references,unavailable}=await prepareStarterSelection(selected,fetchBatchFeeds,controller.signal);
      if(controller.signal.aborted)return;
      const accepted=[...verified,...references];
      if(accepted.length)onAdd(accepted);
      setSelected(unavailable.map(f=>f.id));
      if(unavailable.length)setNotice((accepted.length?accepted.length+' siti aggiunti. ':'')+'Non disponibili al momento: '+unavailable.map(f=>f.name).join(', ')+'. Puoi riprovare o continuare senza aggiungerli.');
      else onContinue?.();
    }catch{if(!controller.signal.aborted)setNotice('Verifica non riuscita. Controlla la connessione e riprova.');}
    finally{if(pending.current===controller){pending.current=null;setBusy(false);}}
  }
  function cancel(){pending.current?.abort();pending.current=null;setBusy(false);setNotice('Verifica annullata.');}
  const tick=(id:string)=>setSelected(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
  return <section className="space-y-3">
    <p className="text-sm text-pal-muted dark:text-pal-lilac">Scegli un’intera categoria oppure i singoli siti. Le fonti con permessi non verificati vengono salvate come collegamenti al sito originale, senza scaricare articoli.</p>
    {STARTER_GROUPS.map(group=>{
      const Icon=icons[group.id],items=starterFeedsFor(group.ids),n=items.filter(f=>selected.includes(f.id)).length,all=n===items.length,open=opened.includes(group.id);
      return <div key={group.id} className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] overflow-hidden">
        <div className="flex items-center px-2 gap-1">
          <button type="button" disabled={busy} role="checkbox" aria-label={'Seleziona tutti i siti: '+group.label} aria-checked={all?true:n?'mixed':false} onClick={()=>setSelected(old=>toggleStarterGroup(old,group.ids))} className="w-11 h-12 flex items-center justify-center shrink-0"><span className={'w-5 h-5 rounded border flex items-center justify-center '+(n?'bg-pal-royal dark:bg-pal-amethyst border-pal-royal dark:border-pal-amethyst text-white dark:text-pal-dark-bg':'border-pal-lilac')}>{all?<Check className="w-4 h-4"/>:n?<Minus className="w-4 h-4"/>:null}</span></button>
          <button type="button" onClick={()=>setOpened(old=>old.includes(group.id)?old.filter(x=>x!==group.id):[...old,group.id])} aria-expanded={open} className="min-w-0 flex-1 flex items-center gap-2 min-h-12 text-left"><Icon className="w-5 h-5 shrink-0 text-pal-royal dark:text-pal-amethyst"/><strong className="text-sm flex-1">{group.label}</strong><span className="text-xs tabular-nums text-pal-muted dark:text-pal-lilac">{n}/{items.length}</span><ChevronDown className={'w-4 h-4 mr-1 shrink-0 '+(open?'rotate-180':'')}/></button>
        </div>
        {open&&<div className="border-t border-pal-lilac/40 dark:border-white/[0.06] divide-y divide-pal-lilac/30 dark:divide-white/[0.04]">{items.map(f=><label key={f.id} className="min-h-12 px-4 flex items-center gap-3 text-sm cursor-pointer"><input type="checkbox" disabled={busy} checked={selected.includes(f.id)} onChange={()=>tick(f.id)} className="w-4 h-4 accent-pal-royal"/><SourceFavicon src={f.faviconUrl} name={f.name} size="md"/><span className="min-w-0 flex-1 break-words">{f.name}{!canFetchEditorialFeed(f.url)&&<span className="block text-[11px] text-pal-muted dark:text-pal-lilac">Solo sito originale</span>}</span></label>)}</div>}
      </div>;
    })}
    {notice&&<p role="status" className="text-xs text-pal-muted dark:text-pal-lilac">{notice}</p>}
    <button type="button" disabled={busy||(!count&&!onContinue)} className={primary+' disabled:opacity-50'} onClick={()=>void submit()}>{busy?<><Loader2 className="w-4 h-4 animate-spin"/> Verifica dei siti…</>:count?<>{'Aggiungi '+count+' '+(count===1?'sito':'siti')}<ArrowRight className="w-4 h-4"/></>:<>Continua senza siti <ArrowRight className="w-4 h-4"/></>}</button>
    {busy?<button type="button" className="w-full min-h-11 text-sm" onClick={cancel}>Annulla verifica</button>:onContinue&&count>0&&<button type="button" className="w-full min-h-11 text-sm" onClick={onContinue}>Continua senza aggiungere altri siti</button>}
  </section>;
}
