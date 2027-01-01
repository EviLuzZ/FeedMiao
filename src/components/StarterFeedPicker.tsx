import {useEffect,useRef,useState,type FormEvent} from 'react';
import {ArrowRight,Globe,Loader2,Plus,Trash2} from 'lucide-react';
import {discoverFeed} from '../lib/clientRss';
import {feedEndpointKey,stripFeedUrlFragment} from '../lib/feedUrl';
import {resolveSmartFeedUrl} from '../lib/readerTools';
import {isSafeHttpUrl,type FeedSource} from '../types/feed';
import {SourceFavicon} from './ArticleImage';

export type StarterFeedInput=Omit<FeedSource,'id'|'enabled'>&{id?:string};

const primary='w-full min-h-12 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm flex items-center justify-center gap-2';

function buildManualFeed(rawUrl:string):StarterFeedInput|null{
  const trimmed=stripFeedUrlFragment(rawUrl.trim());
  if(!trimmed)return null;
  const candidate=/^https?:\/\//i.test(trimmed)?trimmed:`https://${trimmed}`;
  if(!isSafeHttpUrl(candidate))return null;
  try{
    const parsed=new URL(candidate);
    const cleanHost=parsed.hostname.replace(/^www\./,'');
    if(!cleanHost||!cleanHost.includes('.'))return null;
    return {
      name:cleanHost,
      url:stripFeedUrlFragment(parsed.toString()),
      siteUrl:parsed.origin,
      category:'Notizie',
      faviconUrl:`https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=64`,
    };
  }catch{
    return null;
  }
}

export function StarterFeedPicker({onAdd,onContinue}:{onAdd:(feeds:StarterFeedInput[])=>void;onContinue?:()=>void}){
  const [urlInput,setUrlInput]=useState('');
  const [queued,setQueued]=useState<StarterFeedInput[]>([]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [manualCandidate,setManualCandidate]=useState<StarterFeedInput|null>(null);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);

  function addResolvedFeed(feed:StarterFeedInput){
    const key=feedEndpointKey(feed.url);
    if(queued.some(item=>feedEndpointKey(item.url)===key)){
      setNotice('Questo sito è già nella tua lista.');
      return;
    }
    setUrlInput('');
    setManualCandidate(null);
    if(onContinue){
      setQueued(old=>[...old,feed]);
      setNotice(`${feed.name} aggiunto alla lista.`);
    }else{
      onAdd([feed]);
      setNotice(`${feed.name} aggiunto alle tue fonti.`);
    }
  }

  async function handleAddLink(e:FormEvent){
    e.preventDefault();
    if(busy)return;
    const trimmed=stripFeedUrlFragment(urlInput.trim());
    if(!trimmed){
      setNotice('Inserisci l’indirizzo di un sito o di un feed RSS.');
      return;
    }
    const smart=resolveSmartFeedUrl(trimmed);
    const fallback=buildManualFeed(smart.normalizedUrl||trimmed);
    if(!fallback){
      setNotice('Indirizzo non valido. Usa un link completo (es. sito.it o https://sito.it/feed).');
      return;
    }
    setBusy(true);
    setNotice('');
    setManualCandidate(null);
    try{
      const discovered=await discoverFeed(smart.normalizedUrl||fallback.url);
      if(!alive.current)return;
      addResolvedFeed({
        name:discovered.name||smart.label||fallback.name,
        url:stripFeedUrlFragment(discovered.feedUrl),
        siteUrl:discovered.siteUrl||fallback.siteUrl,
        category:smart.suggestedCategory||'Notizie',
        faviconUrl:discovered.faviconUrl||fallback.faviconUrl,
      });
    }catch{
      if(!alive.current)return;
      setManualCandidate(fallback);
      setNotice('Feed non rilevato automaticamente. Puoi aggiungere comunque il link qui sotto.');
    }finally{
      if(alive.current)setBusy(false);
    }
  }

  function removeQueued(url:string){
    const key=feedEndpointKey(url);
    setQueued(old=>old.filter(item=>feedEndpointKey(item.url)!==key));
  }

  function handleContinue(){
    if(busy)return;
    if(queued.length)onAdd(queued);
    onContinue?.();
  }

  return <section className="space-y-3">
    <p className="text-sm text-pal-muted dark:text-pal-lilac">Aggiungi i link dei tuoi siti o feed preferiti. Nessun sito prestabilito verrà inserito: scegli tu le tue fonti ora o in seguito.</p>
    <form className="flex gap-2" onSubmit={e=>{void handleAddLink(e);}}>
      <input
        type="text"
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        aria-label="Link del sito o feed RSS"
        value={urlInput}
        onChange={e=>{setUrlInput(e.target.value);setManualCandidate(null);}}
        placeholder="es. sito.it o https://sito.it/feed"
        maxLength={300}
        className="min-w-0 flex-1 rounded-xl border border-pal-lilac/70 dark:border-white/15 bg-transparent px-3 min-h-11 text-sm"
      />
      <button
        type="submit"
        disabled={busy||!urlInput.trim()}
        aria-label="Aggiungi link"
        className="px-3.5 min-h-11 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-40"
      >
        {busy?<Loader2 className="w-4 h-4 animate-spin"/>:<Plus className="w-4 h-4"/>}
        <span>Aggiungi</span>
      </button>
    </form>
    {manualCandidate&&(
      <button
        type="button"
        onClick={()=>addResolvedFeed(manualCandidate)}
        className="w-full min-h-11 px-3 rounded-xl border border-pal-royal/60 dark:border-pal-amethyst/60 text-sm font-medium text-pal-royal dark:text-pal-amethyst flex items-center justify-center gap-2"
      >
        <Globe className="w-4 h-4 shrink-0"/>
        <span className="truncate">Usa comunque {manualCandidate.name}</span>
      </button>
    )}
    {notice&&<p role="status" className="text-xs text-pal-muted dark:text-pal-lilac">{notice}</p>}
    {queued.length>0&&(
      <ul className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/[0.08] divide-y divide-pal-lilac/30 dark:divide-white/[0.06] overflow-hidden">
        {queued.map(feed=>(
          <li key={feedEndpointKey(feed.url)} className="px-3 py-2 flex items-center gap-2.5 text-sm">
            <SourceFavicon src={feed.faviconUrl} name={feed.name} size="md"/>
            <div className="min-w-0 flex-1">
              <div className="font-medium truncate">{feed.name}</div>
              <div className="text-xs text-pal-muted dark:text-pal-lilac truncate">{feed.url}</div>
            </div>
            <button
              type="button"
              onClick={()=>removeQueued(feed.url)}
              aria-label={'Rimuovi '+feed.name}
              className="w-10 h-10 rounded-lg flex items-center justify-center text-pal-muted dark:text-pal-lilac shrink-0"
            >
              <Trash2 className="w-4 h-4"/>
            </button>
          </li>
        ))}
      </ul>
    )}
    {onContinue&&(
      <button type="button" disabled={busy} className={primary+' disabled:opacity-50'} onClick={handleContinue}>
        {queued.length>0
          ? <>{'Continua con '+queued.length+' '+(queued.length===1?'sito':'siti')}<ArrowRight className="w-4 h-4"/></>
          : <>Continua senza siti <ArrowRight className="w-4 h-4"/></>}
      </button>
    )}
  </section>;
}
