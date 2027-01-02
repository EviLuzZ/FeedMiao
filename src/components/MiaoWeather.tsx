import {useEffect,useRef,useState} from 'react';
import {CloudSun,MapPin,Search,Wind,X} from 'lucide-react';
import {useBackHandler} from '../lib/backNavigation';
import {nativeServices,isNativeAndroid} from '../lib/nativeServices';
import {approximatePlace,fetchWeather,loadWeatherPlace,readWeatherCache,saveWeatherPlace,searchWeatherPlaces,weatherErrorLabel,weatherMascot,writeWeatherCache,loadWeatherAccountPrefs,setWeatherAccountSync,WEATHER_CHANGED,WEATHER_TTL,WeatherFetchError,weatherRefreshDelay,localWeatherDate,localWeatherDayDelay,upcomingWeatherDays,type WeatherErrorKind,type WeatherPlace,type WeatherSnapshot} from '../lib/miaoWeather';

export function useMiaoWeather(){
  const [place,setPlace]=useState(loadWeatherPlace);
  const [snapshot,setSnapshot]=useState<WeatherSnapshot|null>(()=>place?readWeatherCache(place):null);
  const [error,setError]=useState(false);
  const [errorKind,setErrorKind]=useState<WeatherErrorKind|null>(null);
  useEffect(()=>{const update=()=>{const next=loadWeatherPlace();setPlace(prev=>JSON.stringify(prev)===JSON.stringify(next)?prev:next);};window.addEventListener(WEATHER_CHANGED,update);return()=>window.removeEventListener(WEATHER_CHANGED,update);},[]);
  useEffect(()=>{setSnapshot(place?readWeatherCache(place):null);setError(false);setErrorKind(null);},[place]);
  useEffect(()=>{
    if(!place)return;
    const controller=new AbortController();
    let busy=false,lastAttempt:number|null=null,retryUntil=0,wasOffline=false;
    let latest=readWeatherCache(place);
    let timer:number|undefined,requestTimeout:number|undefined;
    const refresh=async()=>{
      window.clearTimeout(timer);timer=undefined;
      if(controller.signal.aborted||document.visibilityState!=='visible'||busy)return;
      const cached=readWeatherCache(place);
      if(cached&&(!latest||cached.at>latest.at))latest=cached;
      if(latest)setSnapshot(latest);
      if(navigator.onLine===false){
        wasOffline=true;
        if(!latest||Date.now()-latest.at>=WEATHER_TTL){setError(true);setErrorKind('offline');}
        return;
      }
      if(wasOffline){wasOffline=false;lastAttempt=null;retryUntil=0;}
      const now=Date.now();
      const baseDelay=weatherRefreshDelay(Date.now(),latest?.at??null,lastAttempt);
      const delay=Math.max(baseDelay,retryUntil>now?retryUntil-now:0);
      if(delay>0){timer=window.setTimeout(()=>void refresh(),delay);return;}
      busy=true;lastAttempt=Date.now();
      const request=new AbortController();const abort=()=>request.abort();
      controller.signal.addEventListener('abort',abort,{once:true});
      requestTimeout=window.setTimeout(abort,12000);
      try{
        const fresh=await fetchWeather(place,request.signal);
        if(!controller.signal.aborted&&!request.signal.aborted){
          latest=fresh;retryUntil=0;writeWeatherCache(place,fresh);setSnapshot(fresh);setError(false);setErrorKind(null);
        }else if(!controller.signal.aborted){
          setError(true);setErrorKind('timeout');
        }
      }catch(err){
        if(!controller.signal.aborted){
          const kind:WeatherErrorKind=request.signal.aborted?'timeout':err instanceof WeatherFetchError?err.kind:'unavailable';
          if(err instanceof WeatherFetchError&&err.retryAfterMs){
            retryUntil=Math.max(retryUntil,Date.now()+err.retryAfterMs);
          }
          setError(true);setErrorKind(kind);
        }
      }
      finally{
        window.clearTimeout(requestTimeout);controller.signal.removeEventListener('abort',abort);
        busy=false;
        if(!controller.signal.aborted)void refresh();
      }
    };
    void refresh();
    document.addEventListener('visibilitychange',refresh);window.addEventListener('online',refresh);window.addEventListener('offline',refresh);
    return()=>{
      controller.abort();window.clearTimeout(timer);window.clearTimeout(requestTimeout);
      document.removeEventListener('visibilitychange',refresh);window.removeEventListener('online',refresh);window.removeEventListener('offline',refresh);
    };
  },[place]);
  const choose=(next:WeatherPlace|null)=>{saveWeatherPlace(next);};
  return {place,snapshot,error,errorKind,choose};
}
export function WeatherSettings({place,onChoose,onClose,embedded=false}:{place:WeatherPlace|null;onChoose:(place:WeatherPlace|null)=>void;onClose:()=>void;embedded?:boolean}){
  const [query,setQuery]=useState(''),[results,setResults]=useState<WeatherPlace[]>([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const [sync,setSync]=useState(()=>loadWeatherAccountPrefs()?.sync===true);
  useEffect(()=>{const update=()=>setSync(loadWeatherAccountPrefs()?.sync===true);window.addEventListener(WEATHER_CHANGED,update);return()=>window.removeEventListener(WEATHER_CHANGED,update);},[]);
  const request=useRef<AbortController|null>(null);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;request.current?.abort();};},[]);
  useBackHandler(!embedded,125,()=>{onClose();return true;});
  function choose(p:WeatherPlace|null){try{onChoose(p);if(!embedded)onClose();setQuery('');setResults([]);}catch{setNotice('Impossibile salvare la preferenza.');}}
  async function search(){
    if(busy||query.trim().length<2)return;setBusy(true);setNotice('');setResults([]);
    const controller=new AbortController();request.current=controller;const timer=window.setTimeout(()=>controller.abort(),12000);
    try{const list=await searchWeatherPlaces(query,controller.signal);if(alive.current){setResults(list);if(!list.length)setNotice('Nessuna città trovata.');}}
    catch{if(alive.current)setNotice('Ricerca non disponibile. Riprova.');}finally{window.clearTimeout(timer);if(alive.current)setBusy(false);}
  }
  async function locate(){
    if(busy)return;setBusy(true);setNotice('');
    try{
      const plugin=nativeServices();let p:WeatherPlace;
      if(isNativeAndroid()){if(!plugin)throw Error();const location=await plugin.weatherLocation();p=approximatePlace(location.city,location.latitude,location.longitude);}
      else{const pos=await new Promise<GeolocationPosition>((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:10000,maximumAge:600000}));p=approximatePlace('Posizione attuale',pos.coords.latitude,pos.coords.longitude);}
      if(alive.current)choose(p);
    }catch{if(alive.current)setNotice('Posizione non disponibile. Cerca una città manualmente.');}finally{if(alive.current)setBusy(false);}
  }
  const body=<div className="space-y-3">
    <p className="text-sm text-pal-muted dark:text-pal-lilac">Il gattino di Oggi cambia con il tempo. Cerca una città o usa una volta la posizione approssimativa. La posizione resta in questo dispositivo, salvo tua scelta di sincronizzare la località con l’account.</p>
    {place&&<p className="text-sm font-semibold">Località: {place.name}</p>}
    <form className="flex gap-2" onSubmit={e=>{e.preventDefault();void search();}}><input aria-label="Città" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Cerca città (es. Sassari, Milano)" maxLength={80} className="min-w-0 flex-1 rounded-xl border border-pal-lilac/70 bg-transparent px-3 min-h-11"/><button type="submit" disabled={busy||query.trim().length<2} aria-label="Cerca città" className="w-11 h-11 rounded-xl bg-pal-royal text-white flex items-center justify-center disabled:opacity-40"><Search className="w-5 h-5"/></button></form>
    {results.map((p,i)=><button type="button" key={i} onClick={()=>choose(p)} className="block w-full text-left min-h-11 px-3 rounded-xl border border-pal-lilac/60 text-sm">{p.name}</button>)}
    <button type="button" disabled={busy} onClick={()=>void locate()} className="w-full min-h-11 rounded-xl flex items-center justify-center gap-2 border border-pal-lilac/70 font-medium text-sm"><MapPin className="w-4 h-4"/> Usa posizione approssimativa</button>
    {busy&&<p role="status" className="text-sm">Attendi…</p>}{notice&&<p role="status" className="text-sm">{notice}</p>}
    <label className="flex items-start gap-3 text-sm p-3 rounded-xl border border-pal-lilac/60"><input type="checkbox" checked={sync} onChange={e=>{try{setWeatherAccountSync(e.target.checked);}catch{setNotice('Impossibile salvare la preferenza.');}}}/><span><strong className="block">Sincronizza località con account</strong><span className="text-xs text-pal-muted dark:text-pal-lilac">Facoltativo. Se accedi a FeedMiao, salva la città e le coordinate arrotondate nel tuo account Firebase, non nei report diagnostici.</span></span></label>
    {place&&<button type="button" onClick={()=>choose(null)} className="w-full min-h-11 rounded-xl border border-pal-lilac/70 text-sm">Disattiva meteo</button>}
    <p className="text-xs text-pal-muted dark:text-pal-lilac">Dati meteo: <a className="underline" href="https://www.met.no/en" target="_blank" rel="noreferrer">MET Norway</a> (CC BY 4.0). Aggiornamento ogni 12 ore mentre Oggi è aperto. Ricerca città tramite geocoder del dispositivo o OpenStreetMap.</p>
  </div>;
  if(embedded)return body;
  return <div className="fixed inset-0 z-[82] bg-black/45 flex items-center justify-center p-4" data-no-pull-refresh><section role="dialog" aria-modal="true" aria-label="MiaoMeteo" className="w-full max-w-[420px] max-h-[85dvh] overflow-y-auto rounded-3xl bg-white dark:bg-pal-dark-card p-5 space-y-4"><header className="flex items-center gap-2"><CloudSun className="w-6 h-6 text-pal-royal dark:text-pal-amethyst"/><h2 className="font-editorial text-xl font-semibold flex-1">MiaoMeteo</h2><button aria-label="Chiudi" type="button" onClick={onClose} className="w-11 h-11 flex items-center justify-center"><X className="w-5 h-5"/></button></header>{body}</section></div>;
}
export function WeatherPreferencesPanel(){
  const [place,setPlace]=useState(loadWeatherPlace);
  useEffect(()=>{const update=()=>setPlace(loadWeatherPlace());window.addEventListener(WEATHER_CHANGED,update);return()=>window.removeEventListener(WEATHER_CHANGED,update);},[]);
  return <WeatherSettings embedded place={place} onChoose={saveWeatherPlace} onClose={()=>{}}/>;
}
export function WeatherInfo({weather}:{weather:ReturnType<typeof useMiaoWeather>}){
  const s=weather.snapshot;const mascot=s?weatherMascot(s.code,s.day,s.wind):null;
  if(!weather.place)return <span className="flex-1"/>;
  const stale=Boolean(s&&(Date.now()-s.at>=WEATHER_TTL||weather.error));
  const unavailableLabel=weather.error?weatherErrorLabel(weather.errorKind):'Meteo';
  return <div className="flex items-center justify-center gap-1 min-w-0 flex-1">
    {s&&mascot?<><strong className="font-editorial text-lg text-pal-deep dark:text-pal-mist whitespace-nowrap">{Math.round(s.temperature)}°</strong><span className="min-w-0 truncate text-xs text-pal-muted dark:text-pal-lilac" title={weather.place.name}>{weather.place.name.split(',')[0]} · {mascot.label}{stale?' · Non aggiornato':''}</span></>:<span className="min-w-0 truncate text-xs text-pal-muted dark:text-pal-lilac" title={weather.place.name}>{weather.place.name.split(',')[0]} · {unavailableLabel}</span>}
  </div>;
}

/** All MiaoMeteo assets use the same transparent square and optical scale. */
export function MiaoWeatherIcon({mascot,decorative=false}:{mascot:ReturnType<typeof weatherMascot>;decorative?:boolean}){
  return <img src={'/miaometeo/'+mascot.id+'.webp'} alt={decorative?'':mascot.label} width={192} height={192} draggable={false} className="block w-full max-w-12 aspect-square object-contain mx-auto"/>;
}

export function WeatherLiteDays({weather}:{weather:ReturnType<typeof useMiaoWeather>}){
  const s=weather.snapshot;
  const [today,setToday]=useState(localWeatherDate);
  useEffect(()=>{
    let timer:number|undefined;
    const update=()=>{window.clearTimeout(timer);setToday(localWeatherDate());if(document.visibilityState==='visible')timer=window.setTimeout(update,localWeatherDayDelay());};
    update();window.addEventListener('focus',update);window.addEventListener('pageshow',update);document.addEventListener('visibilitychange',update);
    return()=>{window.clearTimeout(timer);window.removeEventListener('focus',update);window.removeEventListener('pageshow',update);document.removeEventListener('visibilitychange',update);};
  },[]);
  const days=upcomingWeatherDays(s?.days,today);
  if(!weather.place)return null;
  if(!s?.days?.length){
    return <p className="text-xs text-pal-muted dark:text-pal-lilac">MiaoMeteo: {weather.error?`${weatherErrorLabel(weather.errorKind).toLowerCase()} · riprova più tardi`:'caricamento…'}</p>;
  }
  const stale=Date.now()-s.at>=WEATHER_TTL||weather.error;
  return <section className="rounded-2xl bg-white dark:bg-pal-dark-card border border-pal-lilac/60 dark:border-white/10 p-3">
    <WeatherInfo weather={weather}/>
    <div className="flex items-center justify-center gap-2 mt-1 text-xs text-pal-muted dark:text-pal-lilac">
      <span className="inline-flex items-center gap-1"><Wind className="w-3.5 h-3.5" aria-hidden="true"/>Vento {Math.round(s.wind)} km/h</span>
      {stale&&<span>· {weather.error?`Non aggiornato (${weatherErrorLabel(weather.errorKind)})`:'Dati in cache'}</span>}
    </div>
    <div className="grid grid-cols-5 gap-1 mt-2">{days.map(d=><div key={d.date} className="text-center min-w-0 text-xs text-pal-deep dark:text-pal-mist"><div>{new Intl.DateTimeFormat('it-IT',{weekday:'short',timeZone:'UTC'}).format(new Date(d.date+'T12:00:00Z'))}</div><MiaoWeatherIcon mascot={weatherMascot(d.code,true,0)}/><div className="font-bold">{d.max}°</div><div className="text-pal-muted dark:text-pal-lilac">{d.min}°</div></div>)}</div>
    {!days.length&&<p className="text-xs text-pal-muted mt-2">Previsioni dei prossimi giorni non disponibili in cache.</p>}
    <p className="text-[10px] text-pal-muted dark:text-pal-lilac mt-2">MET Norway · CC BY 4.0 · Min/max stimati dai campioni, giorni UTC · {new Date(s.at).toLocaleString('it-IT')}{stale?' · Dati in cache':''}</p>
  </section>;
}

export function WeatherLiteDialog({weather,onClose}:{weather:ReturnType<typeof useMiaoWeather>;onClose:()=>void}){
  useBackHandler(true,125,()=>{onClose();return true;});
  return <div className="fixed inset-0 z-[82] bg-black/45 flex items-center justify-center p-4" data-no-pull-refresh><section role="dialog" aria-modal="true" aria-label="MiaoMeteo" className="w-full max-w-[420px] max-h-[85dvh] overflow-y-auto rounded-3xl bg-white dark:bg-pal-dark-card p-5 space-y-4"><header className="flex items-center gap-2"><CloudSun className="w-6 h-6 text-pal-royal dark:text-pal-amethyst"/><h2 className="font-editorial text-xl font-semibold flex-1">MiaoMeteo</h2><button aria-label="Chiudi" type="button" onClick={onClose} className="w-11 h-11 flex items-center justify-center"><X className="w-5 h-5"/></button></header><WeatherLiteDays weather={weather}/><WeatherSettings embedded place={weather.place} onChoose={weather.choose} onClose={onClose}/></section></div>;
}
