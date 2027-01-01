import {canShowBetaAd,readBetaSupporter,type AdPlacement} from '../lib/adPolicy';
import {useEffect,useRef,useState} from 'react';
import {isNativeAndroid} from '../lib/nativeServices';

type Placement=AdPlacement;
type PrepareResult={allowed:boolean;reason?:string};
type LoadResult={loaded:boolean;code?:number;reason?:string};
type PositionResult={shown?:boolean};
type AdsPlugin={
  prepare():Promise<PrepareResult>;
  privacy():Promise<void>;
  showRewarded():Promise<{earned:boolean;reason?:string}>;
  loadAd(o:{id:string;placement:Placement}):Promise<LoadResult>;
  positionAd(o:{id:string;x:number;y:number;width:number;height:number;viewport:number;dark:boolean}):Promise<PositionResult|void>;
  hideAd(o:{id:string}):Promise<void>;
  releaseAd(o:{id:string}):Promise<void>;
};

const KEY='feedmiao_admob_test_opt_in';
const MAX_RETRIES=4;

function bridge():AdsPlugin|undefined {
  if(typeof window==='undefined'||!isNativeAndroid())return;
  const c=(window as unknown as {Capacitor?:{isPluginAvailable?:(n:string)=>boolean;Plugins?:{FeedMiaoAds?:AdsPlugin}}}).Capacitor;
  return c?.isPluginAvailable?.('FeedMiaoAds')?c.Plugins?.FeedMiaoAds:undefined;
}

function enabled(){try{return !readBetaSupporter()&&!!bridge()&&localStorage.getItem(KEY)==='true';}catch{return false;}}

let seq=0, preparing:Promise<PrepareResult>|undefined;
function prepare(p:AdsPlugin){
  if(!preparing){
    preparing=p.prepare()
      .catch(()=>({allowed:false,reason:'Plugin annunci non raggiungibile'}))
      .then(r=>{if(!r.allowed)preparing=undefined;return r;});
  }
  return preparing;
}

export function AdMobTestSettings(){
  const [on,setOn]=useState(enabled),[message,setMessage]=useState('');
  if(!bridge())return null;
  return (
    <div className="p-3 space-y-2">
      <label className="flex items-center justify-between gap-3 text-sm font-semibold">
        Prova annunci AdMob
        <input
          type="checkbox"
          checked={on}
          onChange={e=>{
            const next=e.target.checked;
            try{localStorage.setItem(KEY,String(next));}catch{return;}
            setOn(next);
            preparing=undefined;
            window.dispatchEvent(new Event('feedmiao-ads-change'));
            if(next){
              setMessage('Verifica consenso…');
              const p=bridge();
              if(p){
                void prepare(p).then(r=>setMessage(
                  r.allowed
                    ? 'Annunci di test abilitati.'
                    : (r.reason ? `${r.reason}. Nessun annuncio.` : 'Consenso non disponibile. Nessun annuncio.')
                ));
              }
            } else {
              setMessage('');
            }
          }}
        />
      </label>
      <p className="text-xs text-pal-muted dark:text-pal-lilac">Solo annunci dimostrativi Google, senza ricavi. Disattivabile in ogni momento.</p>
      {on&&(
        <button
          type="button"
          className="text-sm text-pal-royal dark:text-pal-amethyst min-h-11"
          onClick={()=>{
            void bridge()?.privacy()
              .then(()=>{preparing=undefined;window.dispatchEvent(new Event('feedmiao-ads-change'));})
              .catch((err:unknown)=>setMessage(err instanceof Error?err.message:'Preferenze non disponibili'));
          }}
        >
          Preferenze pubblicitarie
        </button>
      )}
      {message&&<p role="status" className="text-xs">{message}</p>}
    </div>
  );
}

function NativeAdMobSlot({placement}:{placement:Placement}){
  const ref=useRef<HTMLDivElement>(null),[on,setOn]=useState(enabled),[loaded,setLoaded]=useState(false),[rev,setRev]=useState(0);
  const scheduleRef=useRef<(()=>void)|null>(null);
  const id=useRef('ad-'+(++seq)).current;

  useEffect(()=>{
    const update=()=>{setOn(enabled());setRev(v=>v+1);};
    window.addEventListener('feedmiao-ads-change',update);
    return()=>window.removeEventListener('feedmiao-ads-change',update);
  },[]);

  useEffect(()=>{
    if(loaded)scheduleRef.current?.();
  },[loaded]);

  useEffect(()=>{
    if(!on||!ref.current)return;
    const p=bridge(),el=ref.current;if(!p)return;
    let disposed=false,inFlight=false,ready=false,retries=0,retryAfter=0,timeout=0,retryTimer=0,frame=0,last='',scrollUntil=0,visibleInRoot=false;

    const hide=()=>{if(last!=='hidden'){last='hidden';void p.hideAd({id}).catch(()=>{});}};

    const scheduleRetry=(delayMs:number)=>{
      retries++;
      retryAfter=Date.now()+delayMs;
      if(visibleInRoot&&retries<MAX_RETRIES){
        window.clearTimeout(retryTimer);
        retryTimer=window.setTimeout(()=>{retryTimer=0;if(visibleInRoot)requestLoad();},delayMs);
      }
    };

    const requestLoad=()=>{
      if(disposed||ready||inFlight||retries>=MAX_RETRIES)return;
      const wait=retryAfter-Date.now();
      if(wait>0){
        if(!retryTimer){
          retryTimer=window.setTimeout(()=>{retryTimer=0;if(visibleInRoot)requestLoad();},wait);
        }
        return;
      }
      inFlight=true;
      void prepare(p).then(async r=>{
        if(disposed)return;
        if(!r.allowed){
          scheduleRetry(4000);
          return;
        }
        const result=await p.loadAd({id,placement});
        if(disposed){void p.releaseAd({id}).catch(()=>{});return;}
        if(result.loaded){
          ready=true;
          retries=0;
          setLoaded(true);
          schedule();
        }else{
          scheduleRetry(3500);
        }
      }).catch(()=>{
        scheduleRetry(4000);
      }).finally(()=>{
        inFlight=false;
      });
    };

    const update=()=>{
      frame=0;
      if(disposed||!ready||Date.now()<scrollUntil||document.visibilityState!=='visible'){hide();return;}
      const b=el.getBoundingClientRect(),vw=window.innerWidth,vh=window.innerHeight;
      if(b.width<240||b.height<140||b.top<-2||b.bottom>vh+2||b.left<-2||b.right>vw+2){hide();return;}
      // Inset corner probes inside the 16px rounded-2xl corner radius so elementFromPoint hits el.
      const ix=Math.min(20,b.width/4),iy=Math.min(20,b.height/4);
      const hit=(x:number,y:number)=>{
        if(x<0||y<0||x>=vw||y>=vh)return false;
        const target=document.elementFromPoint(x,y);
        return target===el||(!!target&&el.contains(target));
      };
      if(
        !hit(b.left+ix,b.top+iy)||
        !hit(b.right-ix,b.top+iy)||
        !hit(b.left+ix,b.bottom-iy)||
        !hit(b.right-ix,b.bottom-iy)||
        !hit(b.left+b.width/2,b.top+b.height/2)
      ){hide();return;}
      const x=Math.max(0,Math.round(b.left)),y=Math.max(0,Math.round(b.top));
      const width=Math.min(Math.floor(b.width),vw-x),height=Math.min(Math.floor(b.height),vh-y);
      const rect={id,x,y,width,height,viewport:vw,dark:document.documentElement.classList.contains('dark')};
      const snapshot=JSON.stringify(rect);
      if(snapshot===last)return;
      last=snapshot;
      void p.positionAd(rect).then(res=>{
        if(res&&res.shown===false&&last===snapshot)last='';
      }).catch(()=>{if(last===snapshot)last='';});
    };

    const schedule=()=>{if(frame)cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
    scheduleRef.current=schedule;

    const moved=()=>{
      scrollUntil=Date.now()+140;
      hide();
      window.clearTimeout(timeout);
      timeout=window.setTimeout(schedule,155);
    };

    const visibility=()=>{
      last='';
      if(document.visibilityState==='visible'&&visibleInRoot&&!ready){
        retries=0;
        retryAfter=0;
        requestLoad();
      }
      schedule();
    };

    const observer=new IntersectionObserver(entries=>{
      visibleInRoot=entries.some(e=>e.isIntersecting);
      if(!visibleInRoot){hide();return;}
      if(ready){schedule();return;}
      requestLoad();
    },{rootMargin:'160px 0px',threshold:0});
    observer.observe(el);

    const resize=new ResizeObserver(schedule);
    resize.observe(el);
    const mutations=new MutationObserver(schedule);
    mutations.observe(document.documentElement,{attributes:true,attributeFilter:['class']});
    window.addEventListener('scroll',moved,true);
    window.addEventListener('resize',moved);
    window.addEventListener('focus',visibility);
    window.addEventListener('pageshow',visibility);
    document.addEventListener('visibilitychange',visibility);
    // Detect overlays and transitions without constantly repositioning native views.
    const safety=window.setInterval(schedule,350);

    return()=>{
      disposed=true;
      scheduleRef.current=null;
      observer.disconnect();
      resize.disconnect();
      mutations.disconnect();
      window.clearInterval(safety);
      window.clearTimeout(timeout);
      window.clearTimeout(retryTimer);
      cancelAnimationFrame(frame);
      void p.releaseAd({id}).catch(()=>{});
      setLoaded(false);
      window.removeEventListener('scroll',moved,true);
      window.removeEventListener('resize',moved);
      window.removeEventListener('focus',visibility);
      window.removeEventListener('pageshow',visibility);
      document.removeEventListener('visibilitychange',visibility);
    };
  },[on,rev,id,placement]);

  if(!on)return null;
  return (
    <div
      ref={ref}
      data-feedmiao-ad={placement}
      className={loaded?'relative w-full h-[160px] rounded-2xl bg-white dark:bg-pal-dark-card overflow-hidden':'w-full h-px'}
      aria-label={loaded?'Annuncio di test sponsorizzato':undefined}
    />
  );
}

// The Beta only requests Google demo ads after opt-in. The preview has no ad request.
export function AdMobSlot({placement,hasOriginalContent=true}:{placement:Placement;hasOriginalContent?:boolean}){
 const [supporter,setSupporter]=useState(readBetaSupporter);
 useEffect(()=>{const update=()=>setSupporter(readBetaSupporter());update();window.addEventListener('feedmiao-ads-change',update);window.addEventListener('storage',update);return()=>{window.removeEventListener('feedmiao-ads-change',update);window.removeEventListener('storage',update);};},[]);
 if(!canShowBetaAd(placement,supporter,hasOriginalContent))return null;
 if(import.meta.env?.VITE_BETA_NATIVE_TEST_ADS==='true'&&bridge())return <div className="my-4"><NativeAdMobSlot placement={placement}/></div>;
 return <div aria-label="Spazio pubblicitario dimostrativo" className="my-4 min-h-10 rounded-xl border border-pal-lilac/60 dark:border-white/10 flex items-center justify-center text-xs text-pal-muted">Pubblicità · anteprima Beta</div>;
}
export function canRequestRewardedTest(){return import.meta.env?.VITE_BETA_NATIVE_TEST_ADS==='true'&&enabled()&&!!bridge()?.showRewarded;}
export async function showRewardedCosmetic():Promise<boolean>{
 const p=bridge();
 if(!p||!canRequestRewardedTest()||!(await prepare(p)).allowed||!canRequestRewardedTest())return false;
 const result=await p.showRewarded();
 return result.earned===true&&!readBetaSupporter();
}
