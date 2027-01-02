import {nativeServices} from './nativeServices.ts';
import type {ForecastDay} from './metForecast';

export type WeatherPlace={name:string;latitude:number;longitude:number};
export type WeatherSnapshot={temperature:number;code:number;day:boolean;wind:number;at:number;days?:ForecastDay[];source?:string};
export type WeatherErrorKind='offline'|'timeout'|'forbidden'|'rate_limited'|'unavailable'|'invalid';

export const DEFAULT_WEATHER_API_BASE_URL='https://feedmiao-meteo.feedmiao.workers.dev';
export const WEATHER_TTL=12*60*60*1000;
export const WEATHER_RETRY_DELAY=60*60*1000;

export class WeatherFetchError extends Error{
  readonly kind:WeatherErrorKind;
  readonly status?:number;
  readonly retryAfterMs?:number;
  constructor(kind:WeatherErrorKind,message:string,status?:number,retryAfterMs?:number){
    super(message);
    this.name='WeatherFetchError';
    this.kind=kind;
    this.status=status;
    this.retryAfterMs=retryAfterMs;
  }
}

export function weatherErrorLabel(kind:WeatherErrorKind|null|undefined):string{
  switch(kind){
    case 'offline':return 'Offline';
    case 'timeout':return 'Timeout di rete';
    case 'forbidden':return 'Origine non autorizzata';
    case 'rate_limited':return 'Limite richieste raggiunto';
    case 'invalid':return 'Risposta meteo non valida';
    case 'unavailable':
    default:return 'Servizio non disponibile';
  }
}

/** Resolve the dedicated MiaoMeteo Worker URL without reading VITE_API_BASE_URL. */
export function resolveWeatherApiBaseUrl(override?:string):string{
  const envUrl=(import.meta as {env?:Record<string,string|undefined>}).env?.VITE_WEATHER_API_BASE_URL;
  const raw=(override!==undefined?override:(envUrl??DEFAULT_WEATHER_API_BASE_URL)).trim();
  if(!raw)return DEFAULT_WEATHER_API_BASE_URL;
  let parsed:URL;
  try{parsed=new URL(raw);}catch{throw new WeatherFetchError('invalid','URL backend meteo non valido');}
  if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.search||parsed.hash){
    throw new WeatherFetchError('invalid','URL backend meteo non valido');
  }
  return parsed.origin+parsed.pathname.replace(/\/+$/,'');
}

export function parseRetryAfterMs(header:string|null,now=Date.now()):number|undefined{
  if(!header)return undefined;
  const trimmed=header.trim();
  if(!trimmed)return undefined;
  const seconds=Number(trimmed);
  if(Number.isFinite(seconds)&&seconds>=0){
    return Math.min(WEATHER_TTL,Math.max(60_000,Math.round(seconds*1000)));
  }
  const timestamp=Date.parse(trimmed);
  if(Number.isFinite(timestamp)){
    return Math.min(WEATHER_TTL,Math.max(60_000,timestamp-now));
  }
  return undefined;
}

/** Wake at the cache expiry or retry deadline, never one fixed interval later. */
export function weatherRefreshDelay(now:number,cachedAt:number|null,lastAttempt:number|null):number{
  const expiry=cachedAt!==null&&cachedAt<=now?cachedAt+WEATHER_TTL:now;
  const retry=lastAttempt!==null&&lastAttempt<=now?lastAttempt+WEATHER_RETRY_DELAY:now;
  return Math.max(0,expiry-now,retry-now);
}

const KEY='feedmiao-weather-place-v1',CACHE='feedmiao-weather-cache-lite-v1',SYNC='feedmiao-weather-sync-v1';
export const WEATHER_CHANGED='feedmiao-weather-changed';
export type WeatherAccountPrefs={sync:boolean;place:WeatherPlace|null};

function weatherStorage():Storage{return typeof localStorage!=='undefined'?localStorage:window.localStorage;}
function notifyWeather(){if(typeof window!=='undefined'&&typeof window.dispatchEvent==='function')window.dispatchEvent(new Event(WEATHER_CHANGED));}

export function approximatePlace(name:string,latitude:number,longitude:number):WeatherPlace{
  if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180)throw Error('Posizione non valida');
  return {name:name.trim().slice(0,100)||'Posizione attuale',latitude:Math.round(latitude*10)/10||0,longitude:Math.round(longitude*10)/10||0};
}

/** Undefined means invalid or missing; null is an intentionally disabled weather preference. */
export function decodeWeatherPlace(raw:unknown):WeatherPlace|null|undefined{
  if(raw===null)return null;
  if(!raw||typeof raw!=='object')return undefined;
  const p=raw as Record<string,unknown>;
  if(typeof p.name!=='string'||typeof p.latitude!=='number'||typeof p.longitude!=='number')return undefined;
  try{return approximatePlace(p.name,p.latitude,p.longitude);}catch{return undefined;}
}

export function loadWeatherPlace():WeatherPlace|null{
  try{return decodeWeatherPlace(JSON.parse(weatherStorage().getItem(KEY)||'null'))??null;}catch{return null;}
}

export function saveWeatherPlace(place:WeatherPlace|null){
  const next=decodeWeatherPlace(place);if(next===undefined)throw Error('Località non valida');
  const current=loadWeatherPlace();
  if(next)weatherStorage().setItem(KEY,JSON.stringify(next));else weatherStorage().removeItem(KEY);
  if(JSON.stringify(current)!==JSON.stringify(next)||!next)weatherStorage().removeItem(CACHE);
  notifyWeather();
}

/** The city is never sent with account sync unless explicitly enabled. */
export function loadWeatherAccountPrefs():WeatherAccountPrefs|undefined{
  try{
    const flag=weatherStorage().getItem(SYNC);
    if(flag==='1')return {sync:true,place:loadWeatherPlace()};
    if(flag==='0')return {sync:false,place:null};
  }catch{/* local storage unavailable */}
  return undefined;
}

export function setWeatherAccountSync(enabled:boolean){
  weatherStorage().setItem(SYNC,enabled?'1':'0');notifyWeather();
}

export function decodeWeatherAccountPrefs(raw:unknown):WeatherAccountPrefs|undefined{
  if(!raw||typeof raw!=='object')return undefined;
  const value=raw as Record<string,unknown>;
  if(value.sync===false)return {sync:false,place:null};
  if(value.sync!==true)return undefined;
  const place=decodeWeatherPlace(value.place);
  return place===undefined?undefined:{sync:true,place};
}

export function applyWeatherAccountPrefs(value:WeatherAccountPrefs){
  const prefs=decodeWeatherAccountPrefs(value);if(!prefs)return;
  try{
    weatherStorage().setItem(SYNC,prefs.sync?'1':'0');
    // Opt-out from cloud must not remove a device-local weather choice.
    if(prefs.sync)saveWeatherPlace(prefs.place);
    else notifyWeather();
  }catch{/* local storage unavailable */}
}

function isValidForecastDay(raw:unknown):raw is ForecastDay{
  if(!raw||typeof raw!=='object')return false;
  const d=raw as Record<string,unknown>;
  if(typeof d.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||!Number.isFinite(Date.parse(d.date+'T12:00:00Z')))return false;
  if(typeof d.min!=='number'||typeof d.max!=='number'||typeof d.code!=='number')return false;
  if(!Number.isFinite(d.min)||!Number.isFinite(d.max)||!Number.isFinite(d.code))return false;
  return d.min>=-100&&d.max<=70&&d.min<=d.max&&d.code>=0&&d.code<=99;
}

export function validateWeatherSnapshot(raw:unknown,now=Date.now()):WeatherSnapshot{
  if(!raw||typeof raw!=='object')throw new WeatherFetchError('invalid','Risposta meteo non valida');
  const data=raw as Record<string,unknown>;
  if(
    data.source!=='MET Norway'||
    typeof data.temperature!=='number'||!Number.isFinite(data.temperature)||data.temperature<-100||data.temperature>70||
    typeof data.code!=='number'||!Number.isFinite(data.code)||data.code<0||data.code>99||
    typeof data.wind!=='number'||!Number.isFinite(data.wind)||data.wind<0||data.wind>400||
    typeof data.day!=='boolean'||
    typeof data.at!=='number'||!Number.isFinite(data.at)||data.at<=0||data.at>now+60_000||
    !Array.isArray(data.days)||data.days.length<1||data.days.length>5||
    !data.days.every(isValidForecastDay)
  ){
    throw new WeatherFetchError('invalid','Risposta meteo non valida');
  }
  return {
    temperature:data.temperature,
    code:data.code,
    day:data.day,
    wind:data.wind,
    at:data.at,
    source:'MET Norway',
    days:data.days.map(d=>({date:d.date,min:d.min,max:d.max,code:d.code})),
  };
}

export function readWeatherCache(place:WeatherPlace):WeatherSnapshot|null{
  try{
    const item=JSON.parse(weatherStorage().getItem(CACHE)||'null');
    const d=item?.snapshot;
    if(item?.key!==JSON.stringify(place)||!d||typeof d!=='object')return null;
    if(!Number.isFinite(d.temperature)||!Number.isFinite(d.code)||!Number.isFinite(d.wind)||typeof d.day!=='boolean'||!Number.isFinite(d.at)||d.at>Date.now()+60_000)return null;
    if(d.days!==undefined&&(!Array.isArray(d.days)||!d.days.every(isValidForecastDay)))return null;
    return d;
  }catch{return null;}
}

export function writeWeatherCache(place:WeatherPlace,snapshot:WeatherSnapshot){
  try{weatherStorage().setItem(CACHE,JSON.stringify({key:JSON.stringify(place),snapshot}));}catch{/* optional cache */}
}

export function weatherMascot(code:number,day:boolean,wind:number):{id:string;label:string}{
  if(code>=95)return {id:'thunder',label:'Temporale'};
  if([71,73,75,77,85,86].includes(code))return {id:'snow',label:'Neve'};
  if(code>=51&&code<=82)return {id:'rain',label:'Pioggia'};
  if(code===45||code===48)return {id:'fog',label:'Nebbia'};
  if(wind>=35)return {id:'wind',label:'Vento'};
  if(!day)return {id:'night',label:'Notte'};
  if(code===0)return {id:'sun',label:'Sereno'};
  if(code===1||code===2)return {id:'partly',label:'Parzialmente nuvoloso'};
  return {id:'cloudy',label:'Nuvoloso'};
}

function cleanPlaceSegment(raw:string,query:string):string{
  const parts=raw.split('/').map(s=>s.trim()).filter(Boolean);
  if(parts.length<=1)return raw.trim();
  const q=query.trim().toLowerCase();
  const exact=parts.find(p=>p.toLowerCase()===q);
  if(exact)return exact;
  const starts=parts.find(p=>p.toLowerCase().startsWith(q));
  if(starts)return starts;
  return parts[parts.length-1];
}

type PhotonFeature={
  geometry?:{coordinates?:unknown};
  properties?:{name?:unknown;city?:unknown;state?:unknown;country?:unknown;countrycode?:unknown};
};

async function searchPlacesViaPhoton(term:string,signal:AbortSignal):Promise<WeatherPlace[]>{
  const url='https://photon.komoot.io/api/?'+new URLSearchParams({q:term,limit:'8',osm_tag:'place'});
  const res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
  if(!res.ok)throw Error('Ricerca città non disponibile');
  const data=(await res.json()) as {features?:PhotonFeature[]};
  if(signal.aborted)throw Error('Ricerca annullata');
  if(!Array.isArray(data?.features))return [];
  const candidates:Array<{place:WeatherPlace;score:number}>=[];
  const seen=new Set<string>();
  const qLower=term.toLowerCase();
  for(const f of data.features){
    const coords=f?.geometry?.coordinates;
    if(!Array.isArray(coords)||coords.length<2)continue;
    const lon=Number(coords[0]),lat=Number(coords[1]);
    const props=f.properties??{};
    const rawName=typeof props.name==='string'&&props.name.trim()?props.name:typeof props.city==='string'?props.city:'';
    if(!rawName)continue;
    const city=cleanPlaceSegment(rawName,term);
    const state=typeof props.state==='string'&&props.state.trim()?cleanPlaceSegment(props.state,term):'';
    const country=typeof props.country==='string'&&props.country.trim()?props.country.trim():'';
    const label=[city,state&&state!==city?state:'',country].filter(Boolean).join(', ');
    let place:WeatherPlace;
    try{place=approximatePlace(label,lat,lon);}catch{continue;}
    const key=place.latitude.toFixed(1)+','+place.longitude.toFixed(1);
    if(seen.has(key))continue;
    seen.add(key);
    const cc=typeof props.countrycode==='string'?props.countrycode.toUpperCase():'';
    const cityLower=city.toLowerCase();
    let score=0;
    if(cc==='IT')score+=20;
    if(cityLower===qLower)score+=15;
    else if(cityLower.startsWith(qLower))score+=8;
    candidates.push({place,score});
  }
  return candidates.sort((a,b)=>b.score-a.score).slice(0,6).map(c=>c.place);
}

export async function searchWeatherPlaces(query:string,signal:AbortSignal):Promise<WeatherPlace[]>{
  const term=query.trim().slice(0,80);if(term.length<2)return [];
  const plugin=nativeServices();
  if(plugin?.weatherSearch){
    try{
      const data=await plugin.weatherSearch({query:term});
      if(signal.aborted)throw Error('Ricerca annullata');
      if(Array.isArray(data.places)&&data.places.length>0){
        const nativeResults=data.places.slice(0,6).flatMap(p=>{try{return [approximatePlace(p.name,p.latitude,p.longitude)];}catch{return [];}});
        if(nativeResults.length>0)return nativeResults;
      }
    }catch(err){
      if(signal.aborted)throw err;
    }
  }
  return searchPlacesViaPhoton(term,signal);
}

const inflightWeather=new Map<string,Promise<WeatherSnapshot>>();

function raceWithSignal<T>(promise:Promise<T>,signal:AbortSignal):Promise<T>{
  if(signal.aborted)return Promise.reject(new WeatherFetchError('timeout','Richiesta meteo interrotta'));
  return new Promise<T>((resolve,reject)=>{
    const onAbort=()=>reject(new WeatherFetchError('timeout','Richiesta meteo interrotta'));
    signal.addEventListener('abort',onAbort,{once:true});
    promise.then(
      value=>{signal.removeEventListener('abort',onAbort);resolve(value);},
      err=>{signal.removeEventListener('abort',onAbort);reject(err);},
    );
  });
}

async function fetchWeatherOnce(url:string,signal:AbortSignal):Promise<WeatherSnapshot>{
  let res:Response;
  try{
    res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
  }catch(err){
    if(signal.aborted||(err instanceof Error&&err.name==='AbortError')){
      throw new WeatherFetchError('timeout','Timeout richiesta meteo');
    }
    throw new WeatherFetchError('offline','Rete non disponibile');
  }
  const retryAfterMs=parseRetryAfterMs(res.headers.get('Retry-After'));
  if(res.status===403)throw new WeatherFetchError('forbidden','Accesso meteo non autorizzato',403,WEATHER_TTL);
  if(res.status===429)throw new WeatherFetchError('rate_limited','Servizio meteo temporaneamente limitato',429,retryAfterMs??WEATHER_RETRY_DELAY);
  if(!res.ok)throw new WeatherFetchError('unavailable','Servizio meteo non disponibile',res.status,retryAfterMs??WEATHER_RETRY_DELAY);
  let payload:unknown;
  try{payload=await res.json();}catch{throw new WeatherFetchError('invalid','Risposta meteo non valida',res.status);}
  return validateWeatherSnapshot(payload);
}

/**
 * Fetches MiaoMeteo forecast exclusively from the dedicated Cloudflare Worker
 * (VITE_WEATHER_API_BASE_URL). Sends only 1-decimal rounded coordinates with no
 * cookies, referrer, user IDs, or Firebase tokens, and never falls back to direct APIs.
 */
export async function fetchWeather(place:WeatherPlace,signal:AbortSignal,baseUrlOverride?:string):Promise<WeatherSnapshot>{
  const p=approximatePlace(place.name,place.latitude,place.longitude);
  const base=resolveWeatherApiBaseUrl(baseUrlOverride);
  const query=new URLSearchParams({lat:String(p.latitude),lon:String(p.longitude)});
  const url=base+'/api/weather-lite?'+query;
  const key=base+'|'+p.latitude.toFixed(1)+','+p.longitude.toFixed(1);
  const existing=inflightWeather.get(key);
  if(existing)return raceWithSignal(existing,signal);
  const task=fetchWeatherOnce(url,signal);
  inflightWeather.set(key,task);
  try{
    return await task;
  }finally{
    if(inflightWeather.get(key)===task)inflightWeather.delete(key);
  }
}

/** The forecast dates are UTC calendar labels from the Worker; compare them to the local device day. */
export function localWeatherDate(now=new Date()):string{
 return String(now.getFullYear())+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
}
export function localWeatherDayDelay(now=new Date()):number{
 const tomorrow=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
 return Math.max(1000,tomorrow.getTime()-now.getTime()+100);
}
export function upcomingWeatherDays(days:readonly ForecastDay[]|undefined,today=localWeatherDate()):ForecastDay[]{
 return [...(days??[])].filter(d=>d.date>=today).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,5);
}
