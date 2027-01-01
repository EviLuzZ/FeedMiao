import {canUseArticle} from '../lib/editorialRegistry';
import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {ImageDown,Loader2,ImageOff} from 'lucide-react';
import {fetchArticleOgImage} from '../lib/clientRss';
import {automaticCoverBudget} from '../lib/coverRecovery';
import {imageFailureCache} from '../lib/imageFailureCache';
import {isNetworkOnline} from '../lib/networkAvailability';
import {recordCoverOutcome} from '../lib/diagnosticCounters';
import {isSafeHttpUrl} from '../types/feed';

const manualCoverLoads=new Set<string>();
export function clearManualCoverLoads(){manualCoverLoads.clear();automaticCoverBudget.clear();imageFailureCache.clear();}
function rememberCover(key:string){
  if(!key)return;
  manualCoverLoads.delete(key);manualCoverLoads.add(key);
  if(manualCoverLoads.size>300){const first=manualCoverLoads.values().next().value;if(first)manualCoverLoads.delete(first);}
}

/** Native lazy image rendering plus bounded, visible RSS metadata recovery.
 * On-demand / restricted networks never trigger automatic HTML lookups. */
type ArticleCoverProps = {
 src?:string;link?:string;title:string;autoLoad:boolean;allowDiscovery?:boolean;onOpen?:()=>void;href?:string;onResolved?:(url:string)=>void;className:string;fallback:ReactNode;overlay?:ReactNode;
};
export function ArticleCover(props: ArticleCoverProps) {
  const link=props.link||props.href||'';
  if(link&&!canUseArticle(link,'images')) return <ArticleCoverContent key={link} {...props} src="" allowDiscovery={false} onResolved={undefined}/>;
  return <ArticleCoverContent key={props.link||props.href||props.src||''} {...props} />;
}
function ArticleCoverContent({src,link,title,autoLoad,allowDiscovery=false,onOpen,href,onResolved,className,fallback,overlay}: ArticleCoverProps) {
  const [discovered,setDiscovered]=useState('');
  const manualKey=link||href||src||'';
  const [manual,setManual]=useState(()=>manualCoverLoads.has(manualKey));
  const [failedUrls,setFailedUrls]=useState<string[]>([]);
  const [lookup,setLookup]=useState<'idle'|'loading'|'missing'|'deferred'>('idle');
  const controller=useRef<{pending:AbortController;automatic:boolean}|null>(null);
  const automaticAttempts=useRef(0);
  const resolved=useRef('');
  const failedOffline=useRef(false);
  const trigger=useRef<HTMLButtonElement|null>(null);
  useEffect(()=>()=>{controller.current?.pending.abort();controller.current=null;},[]);
  useEffect(()=>{
    if(autoLoad&&failedOffline.current&&isNetworkOnline()){failedOffline.current=false;setFailedUrls([]);setLookup('idle');automaticAttempts.current=0;}
    if(!autoLoad&&controller.current?.automatic){
      controller.current.pending.abort();controller.current=null;setLookup('idle');
    }
  },[autoLoad]);
  const primary=src&&isSafeHttpUrl(src)?src:'';
  const blockedPrimary=Boolean(primary&&(failedUrls.includes(primary)||imageFailureCache.isBlocked(primary)));
  const safe=[primary,discovered].find(candidate=>candidate&&!failedUrls.includes(candidate)&&!imageFailureCache.isBlocked(candidate))||'';
  const cooldownPrimary=Boolean(primary&&imageFailureCache.isBlocked(primary)&&!failedUrls.includes(primary));
  useEffect(()=>{if(cooldownPrimary)recordCoverOutcome(link||href||primary,'imageCooldown');},[cooldownPrimary,link,href,primary]);
  useEffect(()=>{
    if(safe&&controller.current){controller.current.pending.abort();controller.current=null;setLookup('idle');}
  },[safe]);
  const canDiscover=allowDiscovery&&Boolean(link&&isSafeHttpUrl(link))&&!safe;
  const request=useCallback(async(automatic=false)=>{
    if(!automatic){rememberCover(manualKey);setManual(true);}
    if(!canDiscover||!link||controller.current)return;
    if(automatic){
      if(automaticAttempts.current>=2)return;
      automaticAttempts.current++;
    }
    const pending=new AbortController();controller.current={pending,automatic};
    setLookup('loading');recordCoverOutcome(link,'lookup');
    try{
      const found=await fetchArticleOgImage(link,pending.signal,failedUrls,automatic);
      if(pending.signal.aborted)return;
      if(found.url){setDiscovered(found.url);setLookup('idle');}
      else if(found.status==='deferred'){setLookup('deferred');}
      else {setLookup('missing');recordCoverOutcome(link,'missing');}
    }catch{if(!pending.signal.aborted){setLookup('missing');recordCoverOutcome(link,'missing');}}
    finally{if(controller.current?.pending===pending)controller.current=null;}
  },[canDiscover,link,manualKey,failedUrls]);
  useEffect(()=>{
    const node=trigger.current;
    if(!autoLoad||!canDiscover||lookup!=='idle'||!node||automaticAttempts.current>=2||typeof IntersectionObserver==='undefined')return;
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)&&document.visibilityState==='visible'){
        observer.disconnect();void request(true);
      }
    },{threshold:0.15});
    observer.observe(node);return()=>observer.disconnect();
  },[autoLoad,canDiscover,lookup,request]);
  const fail=(url:string)=>{
    recordCoverOutcome(link||href||url,'failed');
    const online=isNetworkOnline();
    failedOffline.current=!online;
    imageFailureCache.failed(url,online);
    setFailedUrls(prev=>prev.includes(url)?prev:[...prev.slice(-5),url]);
    setLookup('idle');
  };
  const canRetryPrimary=Boolean(blockedPrimary&&!safe);
  const retry=()=>{
    if(isNetworkOnline()&&((canRetryPrimary&&(!canDiscover||lookup==='missing'))||(!primary&&discovered&&!safe&&lookup==='missing'))){
      // Explicit tap may retry a transiently failed primary image; never loop automatically.
      rememberCover(manualKey);imageFailureCache.retry(primary||discovered);setManual(true);setFailedUrls([]);if(primary)setDiscovered('');setLookup('idle');
    }else void request();
  };
  if((safe&&!autoLoad&&!manual)||canDiscover||canRetryPrimary){
    return <button ref={trigger} type="button" data-no-article-gesture onClick={retry} disabled={lookup==='loading'} aria-label={'Carica immagine: '+title} className={className+' flex flex-col gap-1 items-center justify-center bg-pal-lilac/35 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst'}>{lookup==='loading'?<Loader2 className="w-5 h-5 animate-spin"/>:(lookup==='missing'||canRetryPrimary)?<ImageOff className="w-5 h-5"/>:<ImageDown className="w-5 h-5"/>}<span className="text-[10px]">{lookup==='loading'?'Caricamento…':(lookup==='missing'||canRetryPrimary)?'Riprova':'Carica'}</span></button>;
  }
  const content=safe?<><img key={safe} src={safe} alt="" loading={manual?'eager':'lazy'} decoding="async" fetchPriority={manual?'high':'auto'} referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={()=>fail(safe)} onLoad={event=>{
      if(event.currentTarget.naturalWidth<16||event.currentTarget.naturalHeight<16){fail(safe);return;}
      imageFailureCache.retry(safe);
      recordCoverOutcome(link||href||safe,'loaded');
      // Keep old RSS image until the alternative has actually loaded.
      if(discovered===safe&&resolved.current!==safe){resolved.current=safe;recordCoverOutcome(link||safe,'recovered');onResolved?.(safe);}
    }}/>{overlay}</>:<span className="flex items-center justify-center w-full h-full bg-pal-lilac/30 dark:bg-pal-amethyst/10">{fallback}{overlay}</span>;
  if(href&&isSafeHttpUrl(href))return <a href={href} target="_blank" rel="noopener noreferrer" aria-label={title} className={className+' relative block'}>{content}</a>;
  if(onOpen)return <button type="button" onClick={onOpen} aria-label={title} className={className+' relative'}>{content}</button>;
  return <div className={className+' relative'}>{content}</div>;
}
