import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ImageDown,Loader2,ImageOff} from 'lucide-react';
import {fetchArticleOgImage} from '../lib/clientRss';
import {isSafeHttpUrl} from '../types/feed';

const manualCoverLoads=new Set<string>();
export function clearManualCoverLoads(){manualCoverLoads.clear();}
function rememberCover(key:string){
  if(!key)return;
  manualCoverLoads.delete(key);manualCoverLoads.add(key);
  if(manualCoverLoads.size>300){const first=manualCoverLoads.values().next().value;if(first)manualCoverLoads.delete(first);}
}

/** Never requests the HTML of an article merely to fill a missing cover.
 * Known pictures use native lazy loading; missing covers are discovered only
 * after a deliberate tap, even with automatic images enabled.
 */
export function ArticleCover({src,link,title,autoLoad,allowDiscovery=false,onOpen,href,onResolved,className,fallback,overlay}:{
 src?:string;link?:string;title:string;autoLoad:boolean;allowDiscovery?:boolean;onOpen?:()=>void;href?:string;onResolved?:(url:string)=>void;className:string;fallback:ReactNode;overlay?:ReactNode;
}) {
  const [discovered,setDiscovered]=useState('');
  const manualKey=link||href||src||'';
  const [manual,setManual]=useState(()=>manualCoverLoads.has(manualKey));
  const [failedSrc,setFailedSrc]=useState('');
  const [lookup,setLookup]=useState<'idle'|'loading'|'missing'>('idle');
  const controller=useRef<AbortController|null>(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const candidate=src&&isSafeHttpUrl(src)?src:discovered;
  const safe=candidate&&candidate!==failedSrc?candidate:'';
  const canDiscover=allowDiscovery&&Boolean(link&&isSafeHttpUrl(link))&&!candidate;
  const request=async()=>{
    rememberCover(manualKey);
    setManual(true);
    if(!canDiscover||!link||lookup==='loading')return;
    controller.current?.abort();
    const pending=new AbortController();controller.current=pending;
    setLookup('loading');
    try{
      const found=await fetchArticleOgImage(link,pending.signal);
      if(pending.signal.aborted)return;
      if(found){setDiscovered(found);setLookup('idle');onResolved?.(found);}
      else setLookup('missing');
    }catch{if(!pending.signal.aborted)setLookup('missing');}
  };
  if((safe&&!autoLoad&&!manual)||(canDiscover&&lookup!=='missing')){
    return <button type="button" data-no-article-gesture onClick={()=>void request()} disabled={lookup==='loading'} aria-label={'Carica immagine: '+title} className={className+' flex flex-col gap-1 items-center justify-center bg-pal-lilac/35 dark:bg-pal-amethyst/15 text-pal-royal dark:text-pal-amethyst'}>{lookup==='loading'?<Loader2 className="w-5 h-5 animate-spin"/>:<ImageDown className="w-5 h-5"/>}<span className="text-[10px]">{lookup==='loading'?'Caricamento…':'Carica'}</span></button>;
  }
  const content=safe?<><img src={safe} alt="" loading={manual?'eager':'lazy'} decoding="async" referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={()=>setFailedSrc(candidate)}/>{overlay}</>:<span className="flex items-center justify-center w-full h-full bg-pal-lilac/30 dark:bg-pal-amethyst/10">{lookup==='missing'?<ImageOff className="w-5 h-5 text-pal-muted" aria-label="Immagine non disponibile"/>:fallback}{overlay}</span>;
  if(href&&isSafeHttpUrl(href))return <a href={href} target="_blank" rel="noopener noreferrer" aria-label={title} className={className+' relative block'}>{content}</a>;
  if(onOpen)return <button type="button" onClick={onOpen} aria-label={title} className={className+' relative'}>{content}</button>;
  return <div className={className+' relative'}>{content}</div>;
}
