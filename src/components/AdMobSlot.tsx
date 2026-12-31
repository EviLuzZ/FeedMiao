import {useEffect,useRef,useState} from 'react';
import {isNativeAndroid} from '../lib/nativeServices';
type Placement='feed'|'today'|'reader'|'quest';
type ConsentResult={allowed:boolean;stage?:string;errorCode?:number;privacyRequired?:boolean};
type AdsPlugin={
 prepare():Promise<ConsentResult>;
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
let seq=0, preparing:Promise<ConsentResult>|undefined;
function prepare(p:AdsPlugin){
 if(!preparing)preparing=p.prepare().catch(()=>({allowed:false,stage:'bridge'}));
 return preparing;
}
function consentMessage(r:ConsentResult){
 if(r.allowed)return 'Annunci di test abilitati.';
 const code=typeof r.errorCode==='number'&&r.errorCode>0?' (codice Google '+r.errorCode+')':'';
 switch(r.stage){
  case 'update':return 'Google non ha aggiornato il consenso'+code+'. Controlla la connessione o la configurazione AdMob.';
  case 'form':return 'Modulo di consenso non disponibile'+code+'. Nessun annuncio.';
  case 'not_allowed':return 'Google non autorizza le richieste pubblicitarie. Nessun annuncio.';
  case 'initialize':return 'Impossibile inizializzare AdMob. Nessun annuncio.';
  default:return 'Consenso non verificato. Nessun annuncio.';
 }
}
export function AdMobTestSettings(){
 const [on,setOn]=useState(enabled),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[privacyRequired,setPrivacyRequired]=useState(false);
 const verify=async(retry:boolean)=>{
  const p=bridge();if(!p)return;
  setBusy(true);setMessage('Verifica consenso…');
  if(retry&&preparing){await preparing;preparing=undefined;}
  const result=await prepare(p);
  setPrivacyRequired(result.privacyRequired===true);setMessage(consentMessage(result));setBusy(false);
  // Refresh previously mounted slots even when the opt-in flag did not change.
  window.dispatchEvent(new Event('feedmiao-ads-change'));
 };
 useEffect(()=>{if(on&&preparing)void preparing.then(r=>{setPrivacyRequired(r.privacyRequired===true);setMessage(consentMessage(r));});},[on]);
 if(!bridge())return null;
 return <div className="p-3 space-y-2"><label className="flex items-center justify-between gap-3 text-sm font-semibold">Prova annunci AdMob<input type="checkbox" checked={on} disabled={busy} onChange={e=>{const next=e.target.checked;try{localStorage.setItem(KEY,String(next));}catch{return;}setOn(next);if(next){void verify(true);}else{setMessage('');window.dispatchEvent(new Event('feedmiao-ads-change'));}}}/></label>
 <p className="text-xs text-pal-muted dark:text-pal-lilac">Solo annunci dimostrativi Google, senza ricavi. Disattivabile in ogni momento.</p>
 {on&&<div className="flex flex-wrap gap-2"><button type="button" disabled={busy} className="text-sm text-pal-royal dark:text-pal-amethyst min-h-11 disabled:opacity-50" onClick={()=>void verify(true)}>Riprova verifica consenso</button>
 {privacyRequired&&<button type="button" disabled={busy} className="text-sm text-pal-royal dark:text-pal-amethyst min-h-11 disabled:opacity-50" onClick={()=>{setBusy(true);void bridge()?.privacy().then(()=>verify(true)).catch((err:unknown)=>{setBusy(false);setMessage(err instanceof Error?err.message:'Preferenze non disponibili');});}}>Preferenze pubblicitarie</button>}</div>}
 {message&&<p role="status" className="text-xs">{message}</p>}</div>;
}
export function AdMobSlot({placement}:{placement:Placement}){
 const ref=useRef<HTMLDivElement>(null),[on,setOn]=useState(enabled),[loaded,setLoaded]=useState(false),[generation,setGeneration]=useState(0);
 useEffect(()=>{const update=()=>{setOn(enabled());setGeneration(n=>n+1);};window.addEventListener('feedmiao-ads-change',update);return()=>window.removeEventListener('feedmiao-ads-change',update);},[]);
 useEffect(()=>{
  if(!on||!ref.current)return;
  const p=bridge(),el=ref.current;if(!p)return;
  const id='ad-'+(++seq);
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
 },[on,placement,generation]);
 if(!on)return null;
 return <div ref={ref} data-feedmiao-ad={placement} className={loaded?'relative w-full rounded-2xl bg-white dark:bg-pal-dark-card overflow-hidden':'w-full'} style={{height:loaded?168:1}} aria-label={loaded?'Annuncio di test sponsorizzato':undefined}/>;
}
