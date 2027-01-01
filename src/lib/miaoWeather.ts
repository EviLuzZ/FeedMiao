export type WeatherPlace={name:string;latitude:number;longitude:number};
export type WeatherHour={time:string;temperature:number;code:number;day:boolean;wind:number;rain:number|null};
export type WeatherDay={date:string;code:number;min:number;max:number;wind:number;uv:number|null;sunrise:string|null;sunset:string|null};
export type WeatherSnapshot={temperature:number;code:number;day:boolean;wind:number;at:number;feels?:number|null;humidity?:number|null;hours?:WeatherHour[];days?:WeatherDay[]};
const numeric=(v:unknown):number|null=>typeof v==='number'&&Number.isFinite(v)?v:null;
const textTime=(v:unknown):string|null=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)?v:null;
export function parseWeatherDetails(data:any):Pick<WeatherSnapshot,'feels'|'humidity'|'hours'|'days'>{
  const c=data.current??{}, h=data.hourly??{}, d=data.daily??{};
  const hours:WeatherHour[]=[], days:WeatherDay[]=[];
  if(Array.isArray(h.time))for(let i=0;i<Math.min(h.time.length,168);i++){
    const time=textTime(h.time[i]), temperature=numeric(h.temperature_2m?.[i]), code=numeric(h.weather_code?.[i]), wind=numeric(h.wind_speed_10m?.[i]), day=h.is_day?.[i];
    if(time&&(!textTime(c.time)||time>=c.time.slice(0,13)+':00')&&temperature!==null&&code!==null&&wind!==null&&(day===0||day===1))hours.push({time,temperature,code,wind,day:day===1,rain:numeric(h.precipitation_probability?.[i])});
    if(hours.length===24)break;
  }
  if(Array.isArray(d.time))for(let i=0;i<Math.min(d.time.length,7);i++){
    const date=d.time[i],code=numeric(d.weather_code?.[i]),min=numeric(d.temperature_2m_min?.[i]),max=numeric(d.temperature_2m_max?.[i]),wind=numeric(d.wind_speed_10m_max?.[i]);
    if(typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&code!==null&&min!==null&&max!==null&&max>=min&&wind!==null)days.push({date,code,min,max,wind,uv:numeric(d.uv_index_max?.[i]),sunrise:textTime(d.sunrise?.[i]),sunset:textTime(d.sunset?.[i])});
  }
  return {feels:numeric(c.apparent_temperature),humidity:numeric(c.relative_humidity_2m),hours,days};
}
export function weatherPlaceKey(p:WeatherPlace){return JSON.stringify([p.latitude,p.longitude]);}
const FAVORITES='feedmiao-weather-favorites-v1';
export function loadWeatherFavorites():WeatherPlace[]{
  try{const values=JSON.parse(weatherStorage().getItem(FAVORITES)||'[]');return Array.isArray(values)?values.slice(0,8).flatMap(v=>{const p=decodeWeatherPlace(v);return p?[p]:[];}):[];}catch{return [];}
}
export function toggleWeatherFavorite(p:WeatherPlace):WeatherPlace[]{
  const list=loadWeatherFavorites();const key=weatherPlaceKey(p);const next=list.some(v=>weatherPlaceKey(v)===key)?list.filter(v=>weatherPlaceKey(v)!==key):[p,...list].slice(0,8);
  weatherStorage().setItem(FAVORITES,JSON.stringify(next));return next;
}
export async function fetchAirQuality(place:WeatherPlace,signal:AbortSignal):Promise<number|null>{
  const p=approximatePlace(place.name,place.latitude,place.longitude);
  const data=await json('https://air-quality-api.open-meteo.com/v1/air-quality?'+new URLSearchParams({latitude:String(p.latitude),longitude:String(p.longitude),current:'european_aqi',timezone:'auto'}),signal);
  return numeric(data.current?.european_aqi);
}
export const WEATHER_TTL=6*60*60*1000;
export const AIR_QUALITY_TTL=12*60*60*1000;
export const WEATHER_RETRY_DELAY=5*60*1000;
/** Wake at the cache expiry or retry deadline, never one fixed interval later. */
export function weatherRefreshDelay(now:number,cachedAt:number|null,lastAttempt:number|null):number{
  const expiry=cachedAt!==null&&cachedAt<=now?cachedAt+WEATHER_TTL:now;
  const retry=lastAttempt!==null&&lastAttempt<=now?lastAttempt+WEATHER_RETRY_DELAY:now;
  return Math.max(0,expiry-now,retry-now);
}
const KEY='feedmiao-weather-place-v1',CACHE='feedmiao-weather-cache-v1',CITY_CACHE='feedmiao-weather-cities-v2',AIR_CACHE='feedmiao-weather-air-v1',SYNC='feedmiao-weather-sync-v1';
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
  if(next)weatherStorage().setItem(KEY,JSON.stringify(next));else weatherStorage().removeItem(KEY);
  if(!next){for(const key of [CACHE,CITY_CACHE,AIR_CACHE])weatherStorage().removeItem(key);}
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
type CacheEntry<T>={key:string;value:T};
function cacheList<T>(key:string):CacheEntry<T>[]{
  try{const items=JSON.parse(weatherStorage().getItem(key)||'[]');
    return Array.isArray(items)?items.filter(v=>v&&typeof v.key==='string').slice(0,8):[];
  }catch{return [];}
}
function putCache<T>(storageKey:string,place:WeatherPlace,value:T){
  try{const key=weatherPlaceKey(place);
    weatherStorage().setItem(storageKey,JSON.stringify([{key,value},...cacheList<T>(storageKey).filter(v=>v.key!==key)].slice(0,8)));
  }catch{/* optional cache */}
}
function validForecast(d:WeatherSnapshot|undefined):d is WeatherSnapshot{
  return !!d&&Number.isFinite(d.temperature)&&Number.isFinite(d.code)&&Number.isFinite(d.wind)&&typeof d.day==='boolean'&&Number.isFinite(d.at)&&d.at<=Date.now();
}
export function readWeatherCache(place:WeatherPlace):WeatherSnapshot|null{
  const fresh=cacheList<WeatherSnapshot>(CITY_CACHE).find(v=>v.key===weatherPlaceKey(place))?.value;
  if(validForecast(fresh))return fresh;
  // Read the previous Alpha's single-city cache without discarding user preferences.
  try{const item=JSON.parse(weatherStorage().getItem(CACHE)||'null');
    return item?.key===JSON.stringify(place)&&validForecast(item.snapshot)?item.snapshot:null;
  }catch{return null;}
}
export function writeWeatherCache(place:WeatherPlace,snapshot:WeatherSnapshot){putCache(CITY_CACHE,place,snapshot);}
export type AirQualityCache={at:number;value:number|null};
export function readAirQualityCache(place:WeatherPlace):AirQualityCache|null{
  const d=cacheList<AirQualityCache>(AIR_CACHE).find(v=>v.key===weatherPlaceKey(place))?.value;
  return d&&Number.isFinite(d.at)&&d.at<=Date.now()&&(d.value===null||Number.isFinite(d.value))?d:null;
}
export function writeAirQualityCache(place:WeatherPlace,value:AirQualityCache){putCache(AIR_CACHE,place,value);}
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
  const data=await json('https://api.open-meteo.com/v1/forecast?'+new URLSearchParams({latitude:String(p.latitude),longitude:String(p.longitude),current:'temperature_2m,weather_code,is_day,wind_speed_10m,apparent_temperature,relative_humidity_2m',hourly:'temperature_2m,weather_code,is_day,wind_speed_10m,precipitation_probability',daily:'weather_code,temperature_2m_min,temperature_2m_max,wind_speed_10m_max,uv_index_max,sunrise,sunset',forecast_days:'7',timezone:'auto'}),signal);
  const c=data.current;
  if(!c||![c.temperature_2m,c.weather_code,c.wind_speed_10m].every(Number.isFinite)||![0,1].includes(c.is_day))throw Error('Risposta meteo non valida');
  return {temperature:c.temperature_2m,code:c.weather_code,day:c.is_day===1,wind:c.wind_speed_10m,at:Date.now(),...parseWeatherDetails(data)};
}
