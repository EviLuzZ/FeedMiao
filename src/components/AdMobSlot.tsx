import {useEffect,useRef,useState} from 'react';
import {isNativeAndroid} from '../lib/nativeServices';
type Placement='feed'|'today'|'reader'|'quest'|'test';
type Diagnostic={stage?:string;code?:number};
type ConsentResult=Diagnostic&{allowed:boolean};
type AdsPlugin={
 prepare():Promise<ConsentResult>;
 privacy():Promise<void>;
 loadAd(o:{id:string;placement:Placement}):Promise<Diagnostic&{loaded:boolean}>;
 positionAd(o:{id:string;x:number;y:number;width:number;height:number;viewport:number;dark:boolean}):Promise<{shown:boolean}>;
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
function prepare(p:AdsPlugin){if(!preparing)preparing=p.prepare().catch(()=>({allowed:false,stage:'bridge',code:-1})).then(r=>{if(!r.allowed)preparing=undefined;return r;});return preparing;}
function diagnostic(result:Diagnostic){
 const stages:Record<string,string>={origin:'Origine Android non autorizzata',consent:'Consenso pubblicitario non disponibile',busy:'SDK o spazio pubblicitario temporaneamente occupato',slot:'Spazio pubblicitario non valido',admob:'AdMob non ha restituito un annuncio',sdk:'Errore SDK pubblicitario',bridge:'Collegamento Android non disponibile'};
 return (stages[result.stage??'']??'Caricamento non riuscito')+(typeof result.code==='number'?' · codice '+result.code:'');
}
export function AdMobTestSettings(){
 const [on,setOn]=useState(enabled),[message,setMessage]=useState(''),[test,setTest]=useState(0);
 if(!isNativeAndroid())return null;
 if(!bridge())return <p role="status" className="p-3 text-xs">AdMob: collegamento Android non disponibile.</p>;
 return <div className="p-3 space-y-3">
 <label className="flex items-center justify-between gap-3 text-sm font-semibold">Prova annunci AdMob<input type="checkbox" checked={on} onChange={e=>{
 const next=e.target.checked;try{localStorage.setItem(KEY,String(next));}catch{return;}setOn(next);setTest(0);setMessage('');preparing=undefined;window.dispatchEvent(new Event('feedmiao-ads-change'));
 }}/></label>
 <p className="text-xs text-pal-muted dark:text-pal-lilac">Solo annunci di test Google, senza ricavi.</p>
 {on&&<><button type="button" className="min-h-11 px-3 rounded-xl bg-pal-royal dark:bg-pal-amethyst text-white dark:text-pal-dark-bg font-semibold text-sm" onClick={()=>{setMessage('Verifica annuncio di test…');setTest(n=>n+1);}}>Verifica annuncio di test</button>
 <button type="button" className="text-sm text-pal-royal dark:text-pal-amethyst min-h-11" onClick={()=>{void bridge()?.privacy().then(()=>{preparing=undefined;setTest(0);window.dispatchEvent(new Event('feedmiao-ads-change'));setMessage('Preferenze aggiornate. Ripeti il test.');}).catch((err:unknown)=>setMessage(err instanceof Error?err.message:'Preferenze non disponibili'));}}>Preferenze pubblicitarie</button>
 {test>0&&<AdMobSlot key={test} placement="test" onDiagnostic={setMessage}/>}</>}
 {message&&<p role="status" className="text-xs">{message}</p>}
 </div>;
}
export function AdMobSlot({placement,onDiagnostic}:{placement:Placement;onDiagnostic?:(status:string)=>void}){
 const ref=useRef<HTMLDivElement>(null),[on,setOn]=useState(enabled),[loaded,setLoaded]=useState(false);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{const update=()=>{setOn(enabled());setRevision(n=>n+1);};window.addEventListener('feedmiao-ads-change',update);return()=>window.removeEventListener('feedmiao-ads-change',update);},[]);
 useEffect(()=>{
  if(!on||!ref.current)return;
  const p=bridge(),el=ref.current;if(!p)return;
  const id='ad-'+(++seq);
  let disposed=false,requested=false,ready=false,timeout=0,frame=0,last='',scrollUntil=0,retryTimer=0,attempt=0,visible=false,retryable=true;
  const report=(status:string)=>{if(!disposed)onDiagnostic?.(status);};
  const hide=()=>{if(last!=='hidden'){last='hidden';void p.hideAd({id}).catch(()=>{});}};
  const update=()=>{
   frame=0;if(disposed||!ready||Date.now()<scrollUntil||document.visibilityState!=='visible'){hide();return;}
   const b=el.getBoundingClientRect(),vw=window.innerWidth,vh=window.innerHeight;
   const hit=(x:number,y:number)=>{const target=document.elementFromPoint(x,y);return target===el||!!target&&el.contains(target);};
   if(b.width<280||b.height<140||b.top<0||b.bottom>vh||b.left<0||b.right>vw||!hit(b.left+4,b.top+4)||!hit(b.right-4,b.bottom-4)||!hit(b.left+b.width/2,b.top+b.height/2)){hide();return;}
   const rect={id,x:Math.round(b.left),y:Math.round(b.top),width:Math.floor(b.width),height:Math.floor(b.height),viewport:vw,dark:document.documentElement.classList.contains('dark')};
   const snapshot=JSON.stringify(rect);if(snapshot===last)return;last=snapshot;void p.positionAd(rect).then(r=>{if(r.shown)report('Annuncio di test visualizzato.');else{last='';report('Annuncio caricato: scorri per visualizzare tutto lo spazio.');}}).catch(()=>{last='';report('Errore di visualizzazione Android.');});
  };
  const schedule=()=>{if(frame)cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
  const moved=()=>{scrollUntil=Date.now()+140;hide();window.clearTimeout(timeout);timeout=window.setTimeout(schedule,140);};
  const visibility=()=>{last='';schedule();if(visible&&!retryTimer)load();};
  const retry=()=>{if(disposed||ready||attempt>=3||!retryable)return;window.clearTimeout(retryTimer);retryTimer=window.setTimeout(()=>{retryTimer=0;if(visible&&document.visibilityState==='visible')load();},30000);};
  const load=()=>{if(disposed||requested||ready||!visible||!retryable||attempt>=3||document.visibilityState!=='visible')return;
   requested=true;attempt++;report('Richiesta di consenso e caricamento del test…');
   void prepare(p).then(async r=>{if(disposed)return;if(!r.allowed){retryable=r.stage==='busy';report(diagnostic(r));return;}const result=await p.loadAd({id,placement});if(disposed){void p.releaseAd({id}).catch(()=>{});return;}if(result.loaded){ready=true;setLoaded(true);report('Annuncio caricato: scorri per renderlo interamente visibile.');schedule();}else report(diagnostic(result));}).catch(()=>report('Errore di comunicazione con AdMob.')).finally(()=>{requested=false;if(!ready)retry();});
  };
  const observer=new IntersectionObserver(entries=>{
   visible=entries.some(e=>e.isIntersecting);if(!visible){hide();return;}
   if(ready){schedule();return;}if(!retryTimer)load();
  },{rootMargin:'0px',threshold:0});
  observer.observe(el);
  const resize=new ResizeObserver(schedule);resize.observe(el);
  const mutations=new MutationObserver(schedule);mutations.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
  window.addEventListener('scroll',moved,true);window.addEventListener('resize',moved);window.addEventListener('focus',visibility);document.addEventListener('visibilitychange',visibility);
  // Detect overlays and transitions without constantly repositioning native views.
  const safety=window.setInterval(schedule,350);
  return()=>{disposed=true;observer.disconnect();resize.disconnect();mutations.disconnect();window.clearInterval(safety);window.clearTimeout(timeout);window.clearTimeout(retryTimer);cancelAnimationFrame(frame);void p.releaseAd({id}).catch(()=>{});setLoaded(false);window.removeEventListener('scroll',moved,true);window.removeEventListener('resize',moved);window.removeEventListener('focus',visibility);document.removeEventListener('visibilitychange',visibility);};
 },[on,revision,placement,onDiagnostic]);
 if(!on)return null;
 return <div ref={ref} data-feedmiao-ad={placement} className={loaded?'relative w-full rounded-2xl bg-white dark:bg-pal-dark-card overflow-hidden':'w-full'} style={{height:loaded||placement==='test'?168:1}} aria-label={loaded?'Annuncio di test sponsorizzato':undefined}/>;
}
