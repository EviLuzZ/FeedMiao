import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2, Check } from 'lucide-react';
import type { FeedSource } from '../types/feed';
import { prepareFeedEdit, verifyFeedEdit, type FeedEdit, type FeedEditResult } from '../lib/feedEdit';
import { fetchBatchFeeds } from '../lib/clientRss';
import { formatFriendlyError } from '../lib/statusFormatting';

interface Props {
  feed: FeedSource;
  feeds: FeedSource[];
  onSave: (original: FeedSource, edit: FeedEdit) => FeedEditResult;
  onClose: () => void;
}

export function EditFeedForm({feed, feeds, onSave, onClose}:Props) {
  // Capture identity and the two editable fields. The commit combines them with
  // the latest category/paused state, and rejects competing edits or removal.
  const original=useRef(feed).current;
  const [name,setName]=useState(original.name);
  const [url,setUrl]=useState(original.url);
  const [checking,setChecking]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>{request.current?.abort();},[]);

  const cancel=()=>{request.current?.abort();onClose();};
  const submit=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    if(request.current)return;
    setError(null);
    const input={name,url};
    const prepared=prepareFeedEdit(feeds,original,input);
    if(!prepared.ok){setError(prepared.error);return;}
    const controller=new AbortController();
    request.current=controller;
    setChecking(true);
    try{
      const verified=await verifyFeedEdit(prepared,(candidate,signal)=>fetchBatchFeeds([candidate],true,signal),controller.signal);
      if(controller.signal.aborted)return;
      if(!verified.ok){setError(formatFriendlyError(verified.error));return;}
      const saved=onSave(original,input);
      if(!saved.ok){setError(saved.error);return;}
      onClose();
    }catch(err){
      if(!controller.signal.aborted)setError(formatFriendlyError(err instanceof Error?err.message:null,'Impossibile verificare il nuovo feed.'));
    }finally{
      if(request.current===controller){request.current=null;if(!controller.signal.aborted)setChecking(false);}
    }
  };
  const prepared=prepareFeedEdit(feeds,original,{name,url});
  const requiresCheck=prepared.ok?prepared.urlChanged:url.trim()!==original.url;
  const fieldClass='w-full h-10 px-3 rounded-lg bg-white dark:bg-pal-dark-bg border border-pal-lilac dark:border-pal-amethyst/30 text-sm text-pal-deep dark:text-pal-mist focus-visible:outline-2 focus-visible:outline-pal-royal';
  return (
    <form onSubmit={submit} className="space-y-2.5 rounded-xl border border-pal-lilac/65 dark:border-pal-amethyst/20 p-3 bg-white/70 dark:bg-pal-dark-bg/60" aria-label={`Modifica ${original.name}`}>
      <label className="block space-y-1 text-xs font-medium text-pal-muted dark:text-pal-lilac">
        Nome della fonte
        <input value={name} onChange={e=>{setName(e.target.value);setError(null);}} maxLength={120} required disabled={checking} className={fieldClass}/>
      </label>
      <label className="block space-y-1 text-xs font-medium text-pal-muted dark:text-pal-lilac">
        Indirizzo RSS
        <input value={url} onChange={e=>{setUrl(e.target.value);setError(null);}} inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={1000} required disabled={checking} className={fieldClass}/>
      </label>
      <p className="text-[11px] leading-relaxed text-pal-muted dark:text-pal-lilac">Categoria, stato e articoli restano invariati. Un nuovo indirizzo viene verificato prima del salvataggio.</p>
      {error && <p role="alert" className="text-xs text-amber-700 dark:text-amber-400 font-medium">{error} La fonte originale non è stata modificata.</p>}
      <div className="flex gap-2 justify-end flex-wrap">
        <button type="button" onClick={cancel} className="min-h-[40px] px-3 rounded-lg text-xs font-semibold text-pal-muted dark:text-pal-lilac border border-pal-lilac dark:border-pal-amethyst/25">Annulla</button>
        <button type="submit" disabled={checking||(prepared.ok&&!prepared.changed)} className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-lg bg-pal-deep dark:bg-pal-lilac text-pal-mist dark:text-pal-dark-bg text-xs font-semibold disabled:opacity-50" aria-busy={checking}>
          {checking?<Loader2 className="w-3.5 h-3.5 animate-spin"/>:<Check className="w-3.5 h-3.5"/>}
          {checking?'Verifica in corso…':requiresCheck?'Verifica e salva':'Salva'}
        </button>
      </div>
    </form>
  );
}
