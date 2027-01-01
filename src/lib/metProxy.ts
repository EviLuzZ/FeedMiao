import type {Request,Response} from 'express';
import {normalizeMetForecast,type LiteForecast} from './metForecast.ts';
type Cached={data:LiteForecast;expires:number;modified:string|null};
const cache=new Map<string,Cached>(),pending=new Map<string,Promise<Cached>>();
let nextAllowed=0,blockedUntil=0;
const CACHE_TTL=43200000;
export async function metProxy(req:Request,res:Response){
 const agent=process.env.MET_USER_AGENT?.trim();
 if(process.env.MET_TERMS_ACCEPTED!=='true'||!agent)return res.status(503).json({error:'MET Norway non attivato'});
 const rawLat=req.query.lat,rawLon=req.query.lon;
 if(typeof rawLat!=='string'||typeof rawLon!=='string'||!rawLat.trim()||!rawLon.trim())return res.status(400).json({error:'Coordinate non valide'});
 const lat=Number(rawLat),lon=Number(rawLon);
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return res.status(400).json({error:'Coordinate non valide'});
 const key=(Math.round(lat*10)/10).toFixed(1)+','+(Math.round(lon*10)/10).toFixed(1);
 const now=Date.now(),old=cache.get(key);
 if(old&&old.expires>now)return res.json(old.data);
 try{
  let task=pending.get(key);
  if(!task){
   if(now<blockedUntil||now<nextAllowed||pending.size>=5){res.setHeader('Retry-After','60');return res.status(429).json({error:'Riprova più tardi'});}
   nextAllowed=now+200;
   task=(async()=>{
    const [a,b]=key.split(',');
    const headers:Record<string,string>={'User-Agent':agent};
    if(old?.modified)headers['If-Modified-Since']=old.modified;
    const upstream=await fetch('https://api.met.no/weatherapi/locationforecast/2.0/compact?lat='+a+'&lon='+b,{headers,signal:AbortSignal.timeout(10000),redirect:'error'});
    if(upstream.status===429||upstream.status===403){blockedUntil=Date.now()+3600000;throw Error('Provider limit');}
    const expires=Math.max(Date.now()+CACHE_TTL,Date.parse(upstream.headers.get('expires')??'')||0);
    if(upstream.status===304&&old)return {...old,data:{...old.data,at:Date.now()},expires};
    if(!upstream.ok)throw Error('Provider failure');
    return {data:normalizeMetForecast(await upstream.json()),expires,modified:upstream.headers.get('last-modified')};
   })();
   pending.set(key,task);
  }
  const fresh=await task;
  cache.set(key,fresh);
  if(cache.size>2000)cache.delete(cache.keys().next().value!);
  return res.json(fresh.data);
 }catch{return res.status(503).json({error:'Meteo non disponibile'});}
 finally{pending.delete(key);}
}
