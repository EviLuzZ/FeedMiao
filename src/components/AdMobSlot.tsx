import {useEffect,useRef,useState} from 'react';
import {isNativeAndroid} from '../lib/nativeServices';
type Placement='feed'|'today'|'reader'|'quest';
type AdsPlugin={
 prepare():Promise<{allowed:boolean}>;
 privacy():Promise<void>;
 loadAd(o:{id:string;placement:Placement}):Promise<{loaded:boolean}>;
 positionAd(o:{id:string;x:number;y:number;width:number;height:number;viewport:number;dark:boolean}):Promise<void>;
 hideAd(o:{id:string}):Promise<void>;
 releaseAd(o:{id:string}):Promise<void>;
};
const KEY='feedmiao_admob_test_opt_in';
function bridge():AdsPlugin|undefined {
 if(typeof window==='undefined'||!isNativeAndroid())return;
 const c=(window as unknown as {Capacitor?:{isPluginAvailable?:(n:string)=>boolean;Plugins?:{FeedMiaoAds?:AdsPlugin}}}).Capacitor;
 return c?.isPluginAvailable?.('FeedMiaoAds')?c.Plugins?.FeedMiaoAds:undefined;
}
function enabled(){try{return !!bridge()&&localStorage.getItem(KEY)==='true';}catch{return false;}}
let seq=0, preparing:Promise<{allowed:boolean}>|undefined;
function prepare(p:AdsPlugin){if(!preparing)preparing=p.prepare().catch(()=>({allowed:false})).then(r=>{if(!r.allowed)preparing=undefined;return r;});return preparing;}
export function AdMobTestSettings(){
 const [on,setOn]=useState(enabled),[message,setMessage]=useState('');
 if(!bridge())return null;
 return <div className="p-3 space-y-2"><label className="flex items-center justify-between gap-3 text-sm font-semibold">Prova annunci AdMob<input type="checkbox" checked={on} onChange={e=>{const next=e.target.checked;try{localStorage.setItem(KEY,String(next));}catch{return;}setOn(next);preparing=undefined;window.dispatchEvent(new Event('feedmiao-ads-change'));if(next){setMessage('Verifica consenso…');const p=bridge();if(p)void prepare(p).then(r=>setMessage(r.allowed?'Annunci di test abilitati.':'Consenso non disponibile. Nessun annuncio.'));}else setMessage('');}}/></label><p className="text-xs text-pal-muted dark:text-pal-lilac">Solo annunci dimostrativi Google, senza ricavi. Disattivabile in ogni momento.</p>{on&&<button type="button" className="text-sm text-pal-royal dark:text-pal-amethyst min-h-11" onClick={()=>{void bridge()?.privacy().then(()=>{preparing=undefined;window.dispatchEvent(new Event('feedmiao-ads-change'));}).catch((err:unknown)=>setMessage(err instanceof Error?err.message:'Preferenze non disponibili'));}}>Preferenze pubblicitarie</button>}{message&&<p role="status" className="text-xs">{message}</p>}</div>;
}
export function AdMobSlot({placement}:{placement:Placement}){
 const ref=useRef<HTMLDivElement>(null),[on,setOn]=useState(enabled),[loaded,setLoaded]=useState(false);
 const id=useRef('ad-'+(++seq)).current;
 useEffect(()=>{const update=()=>{setOn(enabled());};window.addEventListener('feedmiao-ads-change',update);return()=>window.removeEventListener('feedmiao-ads-change',update);},[]);
 useEffect(()=>{
  if(!on||!ref.current)return;
  const p=bridge(),el=ref.current;if(!p)return;
  let disposed=false,requested=false,ready=false,timeout=0,frame=0,last='',scrollUntil=0;
  const hide=()=>{if(last!=='hidden'){last='hidden';void p.hideAd({id}).catch(()=>{});}};
  const update=()=>{
   frame=0;if(disposed||!ready||Date.now()<scrollUntil||document.visibilityState!=='visible'){hide();return;}
   const b=el.getBoundingClientRect(),vw=window.innerWidth,vh=window.innerHeight;
   const hit=(x:number,y:number)=>{const target=document.elementFromPoint(x,y);return target===el||!!target&&el.contains(target);};
   if(b.width<280||b.height<140||b.top<0||b.bottom>vh||b.left<0||b.right>vw||!hit(b.left+4,b.top+4)||!hit(b.right-4,b.bottom-4)||!hit(b.left+b.width/2,b.top+b.height/2)){hide();return;}
   const rect={id,x:Math.round(b.left),y:Math.round(b.top),width:Math.floor(b.width),height:Math.floor(b.height),viewport:vw,dark:document.documentElement.classList.contains('dark')};
   const snapshot=JSON.stringify(rect);if(snapshot===last)return;last=snapshot;void p.positionAd(rect).catch(()=>{last='';});
  };
  const schedule=()=>{if(frame)cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
  const moved=()=>{scrollUntil=Date.now()+140;hide();window.clearTimeout(timeout);timeout=window.setTimeout(schedule,140);};
  const visibility=()=>{last='';schedule();};
  const observer=new IntersectionObserver(entries=>{
   if(!entries.some(e=>e.isIntersecting)){hide();return;}
   if(requested){schedule();return;}requested=true;
   void prepare(p).then(async r=>{if(disposed||!r.allowed)return;const result=await p.loadAd({id,placement});if(disposed){void p.releaseAd({id}).catch(()=>{});return;}if(result.loaded){ready=true;setLoaded(true);schedule();}}).catch(()=>{});
  },{rootMargin:'0px',threshold:0});
  observer.observe(el);
  const resize=new ResizeObserver(schedule);resize.observe(el);
  const mutations=new MutationObserver(schedule);mutations.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
  window.addEventListener('scroll',moved,true);window.addEventListener('resize',moved);window.addEventListener('focus',visibility);document.addEventListener('visibilitychange',visibility);
  // Detect overlays and transitions without constantly repositioning native views.
  const safety=window.setInterval(schedule,350);
  return()=>{disposed=true;observer.disconnect();resize.disconnect();mutations.disconnect();window.clearInterval(safety);window.clearTimeout(timeout);cancelAnimationFrame(frame);void p.releaseAd({id}).catch(()=>{});setLoaded(false);window.removeEventListener('scroll',moved,true);window.removeEventListener('resize',moved);window.removeEventListener('focus',visibility);document.removeEventListener('visibilitychange',visibility);};
 },[on,id,placement]);
 if(!on)return null;
 return <div ref={ref} data-feedmiao-ad={placement} className={loaded?'relative w-full rounded-2xl bg-white dark:bg-pal-dark-card overflow-hidden':'w-full'} style={{height:loaded?168:1}} aria-label={loaded?'Annuncio di test sponsorizzato':undefined}/>;
}
