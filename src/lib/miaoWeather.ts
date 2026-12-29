export type WeatherPlace={name:string;latitude:number;longitude:number};
export type WeatherSnapshot={temperature:number;code:number;day:boolean;wind:number;at:number};
export const WEATHER_TTL=30*60*1000;
const KEY='feedmiao-weather-place-v1',CACHE='feedmiao-weather-cache-v1';
export function approximatePlace(name:string,latitude:number,longitude:number):WeatherPlace{
  if(!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180)throw Error('Posizione non valida');
  return {name:name.trim().slice(0,100)||'Posizione attuale',latitude:Math.round(latitude*10)/10,longitude:Math.round(longitude*10)/10};
}
export function loadWeatherPlace():WeatherPlace|null{
  try{const p=JSON.parse(localStorage.getItem(KEY)||'null');return p&&typeof p.name==='string'?approximatePlace(p.name,p.latitude,p.longitude):null;}catch{return null;}
}
export function saveWeatherPlace(place:WeatherPlace|null){
  if(place)localStorage.setItem(KEY,JSON.stringify(place));else localStorage.removeItem(KEY);
  localStorage.removeItem(CACHE);
}
export function readWeatherCache(place:WeatherPlace):WeatherSnapshot|null{
  try{const item=JSON.parse(localStorage.getItem(CACHE)||'null');const d=item?.snapshot;
    return item?.key===JSON.stringify(place)&&Number.isFinite(d?.temperature)&&Number.isFinite(d?.code)&&Number.isFinite(d?.wind)&&typeof d?.day==='boolean'&&Number.isFinite(d?.at)&&d.at<=Date.now()?d:null;
  }catch{return null;}
}
export function writeWeatherCache(place:WeatherPlace,snapshot:WeatherSnapshot){
  try{localStorage.setItem(CACHE,JSON.stringify({key:JSON.stringify(place),snapshot}));}catch{/* optional cache */}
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
  const data=await json('https://api.open-meteo.com/v1/forecast?'+new URLSearchParams({latitude:String(p.latitude),longitude:String(p.longitude),current:'temperature_2m,weather_code,is_day,wind_speed_10m',timezone:'auto'}),signal);
  const c=data.current;
  if(!c||![c.temperature_2m,c.weather_code,c.wind_speed_10m].every(Number.isFinite)||![0,1].includes(c.is_day))throw Error('Risposta meteo non valida');
  return {temperature:c.temperature_2m,code:c.weather_code,day:c.is_day===1,wind:c.wind_speed_10m,at:Date.now()};
}
