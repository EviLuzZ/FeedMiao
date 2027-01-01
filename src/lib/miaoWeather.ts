import type {ForecastDay} from './metForecast';
export type WeatherPlace={name:string;latitude:number;longitude:number};
export type WeatherSnapshot={temperature:number;code:number;day:boolean;wind:number;at:number;days?:ForecastDay[];source?:string};
export const WEATHER_TTL=24*60*60*1000;
export const WEATHER_RETRY_DELAY=60*60*1000;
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
  return {name:name.trim().slice(0,100)||'Posizione attuale',latitude:Math.round(latitude*10)/10,longitude:Math.round(longitude*10)/10};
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
export function readWeatherCache(place:WeatherPlace):WeatherSnapshot|null{
  try{const item=JSON.parse(weatherStorage().getItem(CACHE)||'null');const d=item?.snapshot;
    return item?.key===JSON.stringify(place)&&Number.isFinite(d?.temperature)&&Number.isFinite(d?.code)&&Number.isFinite(d?.wind)&&typeof d?.day==='boolean'&&Number.isFinite(d?.at)&&d.at<=Date.now()?d:null;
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
async function json(url:string,signal:AbortSignal){
  const res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
  if(!res.ok)throw Error('Meteo non disponibile');
  return res.json();
}
export async function searchWeatherPlaces(query:string,signal:AbortSignal):Promise<WeatherPlace[]>{
  const term=query.trim().slice(0,80);if(term.length<2)return [];
  const data=await json('https://geocoding-api.open-meteo.com/v1/search?'+new URLSearchParams({name:term,count:'6',language:'it',format:'json'}),signal);
  if(!Array.isArray(data.results))return [];
  return data.results.slice(0,6).flatMap((p:Record<string,unknown>)=>{
    if(typeof p.name!=='string'||typeof p.latitude!=='number'||typeof p.longitude!=='number')return [];
    try{return [approximatePlace([p.name,p.admin1,p.country].filter(v=>typeof v==='string'&&v).join(', '),p.latitude,p.longitude)];}catch{return [];}
  });
}
export async function fetchWeather(place:WeatherPlace,signal:AbortSignal):Promise<WeatherSnapshot>{
  const p=approximatePlace(place.name,place.latitude,place.longitude);
  const base=(import.meta.env?.VITE_API_BASE_URL||'').replace(/\/+$/,'');
  const data=await json(base+'/api/weather-lite?'+new URLSearchParams({lat:String(p.latitude),lon:String(p.longitude)}),signal);
  if(data?.source!=='MET Norway'||!Number.isFinite(data.temperature)||!Number.isFinite(data.code)||!Number.isFinite(data.at)||!Array.isArray(data.days)||!data.days.length||data.days.length>7||data.days.some((d:ForecastDay)=>!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||![d.min,d.max,d.code].every(Number.isFinite)))throw Error('Risposta meteo non valida');
  return data;
}
