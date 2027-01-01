import {useEffect,useState} from 'react';
import {ArrowLeft,ChevronRight,MapPin,Settings,Star} from 'lucide-react';
import {WeatherSettings,type useMiaoWeather} from './MiaoWeather';
import {fetchAirQuality,loadWeatherFavorites,toggleWeatherFavorite,weatherMascot,weatherPlaceKey,WEATHER_TTL,type WeatherSnapshot} from '../lib/miaoWeather';
import {useBackHandler} from '../lib/backNavigation';

type Weather=ReturnType<typeof useMiaoWeather>;
const degrees=(n:number|null|undefined)=>n==null?'—':Math.round(n)+'°';
const time=(n:string|null|undefined)=>n?.slice(11,16)||'—';
function Cat({code=0,day=true,wind=0,size='w-12 h-12'}:{code?:number;day?:boolean;wind?:number;size?:string}){
 const m=weatherMascot(code,day,wind);
 return <img src={'/miaometeo/'+m.id+'.webp'} alt={m.label} className={size+' object-contain shrink-0'} draggable={false}/>;
}
export function WeatherModule({weather,onOpen,compact=false}:{weather:Weather;onOpen:()=>void;compact?:boolean}){
 const s=weather.snapshot,d=s?.days?.[0];
 return <button type="button" onClick={onOpen} aria-label="Apri MiaoMeteo" className={'w-full rounded-2xl bg-linear-to-br from-pal-royal to-pal-amethyst text-white p-3 flex items-center gap-3 text-left '+(compact?'min-h-16':'min-h-24')}>
 <Cat code={s?.code} day={s?.day} wind={s?.wind} size={compact?'w-12 h-12':'w-20 h-20'}/><span className="flex-1 min-w-0"><span className="block truncate text-xs font-semibold">{weather.place?.name||'MiaoMeteo'}</span><strong className="block text-3xl tabular-nums">{s?degrees(s.temperature):'Meteo'}</strong><span className="block text-sm">{s?weatherMascot(s.code,s.day,s.wind).label:weather.place?'Dati non disponibili':'Scegli una località'}</span>{s&&Date.now()-s.at>=WEATHER_TTL&&<span className="text-xs">Non aggiornato</span>}</span>{d&&<span className="text-sm shrink-0">↑ {degrees(d.max)}<br/>↓ {degrees(d.min)}</span>}<ChevronRight className="w-5 h-5 shrink-0"/></button>;
}
const airCache=new Map<string,{at:number;value:number|null}>();
function useAirQuality(weather:Weather){
 const place=weather.place,key=place?weatherPlaceKey(place):'';
 const [result,setResult]=useState<{key:string;value:number|null}>({key:'',value:null});
 useEffect(()=>{
  if(!place)return;
  const cached=airCache.get(key);
  if(cached&&Date.now()-cached.at<WEATHER_TTL){setResult({key,value:cached.value});return;}
  if(navigator.onLine===false||document.visibilityState!=='visible'){setResult({key,value:cached?.value??null});return;}
  const controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),10000);
  void fetchAirQuality(place,controller.signal).then(value=>{if(!controller.signal.aborted){if(airCache.size>=8)airCache.delete(airCache.keys().next().value!);airCache.set(key,{at:Date.now(),value});setResult({key,value});}}).catch(()=>{}).finally(()=>window.clearTimeout(timer));
  return()=>{controller.abort();window.clearTimeout(timer);};
 },[key,place,weather.snapshot?.at]);
 return result.key===key?result.value:null;
}
function phrase(s:WeatherSnapshot){
 const id=weatherMascot(s.code,s.day,s.wind).id;
 return id==='sun'?'Miao! Una giornata da passeggiata.':id==='night'?'Miao, è ora di riposare.':id==='rain'||id==='thunder'?'Miao! Meglio tenere le zampette al coperto.':'Miao! Controlliamo il cielo insieme.';
}
export function MiaoWeatherPage({weather,onBack}:{weather:Weather;onBack:()=>void}){
 const [settings,setSettings]=useState(false),[favorites,setFavorites]=useState(loadWeatherFavorites),[notice,setNotice]=useState('');
 const {place,snapshot:s}=weather,d=s?.days?.[0],aqi=useAirQuality(weather);
 useBackHandler(true,110,()=>{onBack();return true;});
 const starred=!!place&&favorites.some(p=>weatherPlaceKey(p)===weatherPlaceKey(place));
 const card='rounded-2xl bg-white/90 dark:bg-pal-dark-card/95 p-3 text-pal-deep dark:text-pal-mist';
 const btn='w-11 h-11 flex items-center justify-center rounded-xl text-pal-royal dark:text-pal-amethyst';
 const days=s?.days??[],low=Math.min(...days.map(x=>x.min)),high=Math.max(...days.map(x=>x.max)),range=Math.max(1,high-low);
 const metrics=[['Percepita',degrees(s?.feels),'partly'],['Umidità',s?.humidity==null?'—':s.humidity+'%','rain'],['Vento',s?Math.round(s.wind)+' km/h':'—','wind'],['Indice UV max',d?.uv==null?'—':String(d.uv),'sun'],['Qualità aria (AQI europeo)',aqi==null?'—':String(Math.round(aqi)),'partly'],['Alba',time(d?.sunrise),'sun'],['Tramonto',time(d?.sunset),'night']];
 return <section aria-label="MiaoMeteo" className="space-y-3 pb-4" data-no-pull-refresh>
 <header className="flex items-center gap-2"><button type="button" className={btn} onClick={onBack} aria-label="Torna a Oggi"><ArrowLeft/></button><h1 className="font-editorial text-2xl font-bold flex-1">MiaoMeteo</h1><button type="button" disabled={!place} className={btn+' disabled:opacity-40'} aria-label={starred?'Rimuovi preferito':'Salva città preferita'} aria-pressed={starred} onClick={()=>{if(place)try{setFavorites(toggleWeatherFavorite(place));}catch{setNotice('Impossibile salvare la città.');}}}><Star fill={starred?'currentColor':'none'}/></button><button type="button" className={btn} aria-label="Impostazioni meteo" onClick={()=>setSettings(true)}><Settings/></button></header>
 {!!favorites.length&&<div className="flex gap-2 overflow-x-auto pb-1">{favorites.map(p=><button type="button" key={weatherPlaceKey(p)} className="shrink-0 rounded-full border border-pal-lilac px-3 min-h-11 text-sm" onClick={()=>weather.choose(p)}>{p.name.split(',')[0]}</button>)}</div>}
 {notice&&<p role="status">{notice}</p>}
 <div className={'rounded-3xl p-3 space-y-3 bg-linear-to-b '+(s&&!s.day?'from-[#25294f] via-[#586494] to-[#b4a5c9]':'from-[#237cce] via-[#91bfe9] to-[#f0c3d7]')}>
 <div className="text-center text-white">
 <button type="button" className="mx-auto flex items-center gap-2 min-h-11 font-semibold" onClick={()=>setSettings(true)}><MapPin size={18}/>{place?.name||'Scegli una località'}<ChevronRight size={16}/></button>
 {s?<><div className="flex justify-center"><Cat code={s.code} day={s.day} wind={s.wind} size="w-44 h-44 sm:w-52 sm:h-52"/></div><div className="flex items-center justify-center gap-4"><strong className="text-6xl font-bold tabular-nums">{degrees(s.temperature)}C</strong>{d&&<div className="rounded-xl bg-white/80 text-slate-900 p-2 text-sm font-bold">↑ {degrees(d.max)}<br/>↓ {degrees(d.min)}</div>}</div><p className="text-xl font-semibold">{weatherMascot(s.code,s.day,s.wind).label}</p><p className="text-sm mt-2">Percepita {degrees(s.feels)} · Umidità {s.humidity==null?'—':s.humidity+'%'}</p><p className="text-sm mt-1">{Date.now()-s.at>=WEATHER_TTL?'Dati non aggiornati · ':''}Aggiornato {new Date(s.at).toLocaleTimeString('it-IT',{hour:'2-digit',minute:'2-digit'})}</p></>:<><div className="flex justify-center"><Cat size="w-36 h-36"/></div><p className="font-semibold">{place?(weather.error?'Meteo non disponibile':'In attesa dei dati meteo…'):'Configura MiaoMeteo'}</p></>}
 </div>
 {s&&<div className={card+' text-center font-medium text-sm'}>{phrase(s)}</div>}
 {!!s?.hours?.length&&<div className={card}><h2 className="font-bold text-lg">Prossime 24 ore</h2><div className="flex gap-2 overflow-x-auto mt-2">{s.hours.map(h=><div key={h.time} className="min-w-[58px] text-center space-y-1"><span className="text-xs">{time(h.time)}</span><Cat code={h.code} day={h.day} wind={h.wind}/><strong>{degrees(h.temperature)}</strong>{h.rain!==null&&<div className="text-xs">{h.rain}% pioggia</div>}</div>)}</div></div>}
 {!!days.length&&<div className={card}><h2 className="font-bold text-lg mb-1">Prossimi 7 giorni</h2>{days.map((x,i)=><div key={x.date} className="flex items-center gap-2 py-1 border-b border-black/5 dark:border-white/10 last:border-0"><span className="w-[70px] shrink-0 text-sm capitalize">{i===0?'Oggi':new Intl.DateTimeFormat('it-IT',{weekday:'short',timeZone:'UTC'}).format(new Date(x.date+'T12:00:00Z'))}</span><Cat code={x.code} wind={x.wind}/><span className="w-8 text-right text-sm">{degrees(x.min)}</span><span className="relative flex-1 min-w-4 rounded-full h-2 bg-slate-300/50"><span className="absolute h-full rounded-full bg-linear-to-r from-sky-400 to-amber-400" style={{left:((x.min-low)/range*100)+'%',width:((x.max-x.min)/range*100)+'%'}}/></span><strong className="w-8 text-right text-sm">{degrees(x.max)}</strong></div>)}</div>}
 {s&&<div className="grid grid-cols-2 gap-2">{metrics.map(([label,value,cat])=><div key={label} className={card+' flex items-center gap-2 min-w-0'}><img alt="" src={'/miaometeo/'+cat+'.webp'} className="w-10 h-10 object-contain shrink-0"/><div className="min-w-0"><p className="text-xs break-words">{label}</p><strong className="text-base">{value}</strong></div></div>)}</div>}
 </div>
 <p className="text-xs text-pal-muted dark:text-pal-lilac text-center">Previsioni e qualità dell’aria: <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="underline">Open-Meteo</a> · CAMS (AQI). Dati indicativi, non allerte ufficiali.</p>
 {settings&&<WeatherSettings place={place} onChoose={weather.choose} onClose={()=>setSettings(false)}/>}
 </section>;
}
