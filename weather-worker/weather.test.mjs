import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coordinates, gateway, normalize, reserveGate, WeatherService, TTL} from './weather.mjs';
import {normalizeMetForecast} from '../src/lib/metForecast.ts';
class Store {
  constructor(){this.cache=new Map();this.gate=null;}
  get(k){return this.cache.get(k);}
  put(k,v){this.cache.set(k,v);}
  reserve(now){const r=reserveGate(this.gate,now);if(r.allowed)this.gate=r.state;return r;}
  block(until){this.gate.blocked=Math.max(this.gate.blocked,until);}
}
const start=Date.UTC(2027,0,1,0,0),point=coordinates(new URL('https://a.test/?lat=40.73&lon=8.57'));
const raw={properties:{timeseries:Array.from({length:6},(_,i)=>({time:`2027-01-0${i+1}T12:00:00Z`,data:{instant:{details:{air_temperature:12+i,wind_speed:3}},next_1_hours:{summary:{symbol_code:'partlycloudy_day'}}}}))}};
test('coordinate parsing, rounding, ranges, no arbitrary URL or duplicate parameters',()=>{
  assert.deepEqual(point,{lat:'40.7',lon:'8.6',key:'40.7,8.6'});
  for(const q of ['lat=100&lon=8','lat=1&lon=200','lat=1&lat=2&lon=3','lat=&lon=3','lat=1e2&lon=3','lat=1&lon=3&url=https://evil.test','lat=a&lon=4','lat=1','lat=-Infinity&lon=3'])assert.equal(coordinates(new URL('https://a.test/?'+q)),null,q);
});
test('five-day schema exactly matches stable app normalizer',()=>{
  assert.deepEqual(normalize(raw,start),normalizeMetForecast(raw,start));
  assert.equal(normalize(raw,start).days.length,5);
  assert.throws(()=>normalize({}));
  assert.throws(()=>normalize({properties:{timeseries:Array(401).fill(null)}}));
});
test('shared persistent cache, coalesced identical requests and exact conditional request',async()=>{
  let now=start,calls=0;
  let unblock; const block=new Promise(r=>unblock=r);
  const store=new Store();
  const request=async(url,options)=>{
    calls++;
    assert.equal(url,'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=40.7&lon=8.6');
    assert.match(options.headers.get('User-Agent'),/feedmiao@gmail.com/);
    assert.equal(options.headers.get('CF-Connecting-IP'),'2a06:98c0:3600::103');
    assert.equal(options.headers.has('cookie'),false);
    if(calls===1){await block;return Response.json(raw,{headers:{Expires:new Date(start+TTL+1000).toUTCString(),'Last-Modified':new Date(start-60000).toUTCString()}});}
    assert.equal(options.headers.get('If-Modified-Since'),new Date(start-60000).toUTCString());
    return new Response(null,{status:304});
  };
  const make=()=>new WeatherService(store,{agent:'FeedMiao (feedmiao@gmail.com)',enabled:'true',request,now:()=>now});
  const w=make(),a=w.forecast(point),b=w.forecast(point);
  assert.equal(calls,1);unblock();
  assert.deepEqual(await (await a).json(),await (await b).json());
  now=start+TTL;const cached=await make().forecast(point);assert.equal(cached.status,200);assert.equal(calls,1);
  now=start+TTL+1001;const refreshed=await make().forecast(point);assert.equal(refreshed.status,200);assert.equal(calls,2);assert.equal((await refreshed.json()).at,now);
});
test('the 12 hour cache floor is respected if provider expiry is sooner',async()=>{
 let now=start,calls=0;const w=new WeatherService(new Store(),{enabled:'true',agent:'FeedMiao (feedmiao@gmail.com)',now:()=>now,request:async()=>{calls++;return Response.json(raw,{headers:{Expires:new Date(start+60000).toUTCString()}});}});
 assert.equal((await w.forecast(point)).status,200);now=start+TTL-1;
 assert.equal((await w.forecast(point)).status,200);assert.equal(calls,1);
});
test('global rate gate persists across service instances, caps upstream per day and honors backoff',async()=>{
 const store=new Store();let now=start,calls=0;
 const options={enabled:'true',agent:'FeedMiao (feedmiao@gmail.com)',now:()=>now,request:async()=>{calls++;return new Response(null,{status:429,headers:{'Retry-After':'7200'}});}};
 assert.equal((await new WeatherService(store,options).forecast(point)).status,429);
 now+=10000;const other=coordinates(new URL('https://a.test/?lat=30&lon=40'));
 assert.equal((await new WeatherService(store,options).forecast(other)).status,429);assert.equal(calls,1);
 let s=reserveGate(null,start).state;assert.equal(reserveGate(s,start+1).allowed,false);
 for(let i=1;i<1000;i++){const r=reserveGate(s,start+i*1000);assert.equal(r.allowed,true);s=r.state;}
 assert.equal(reserveGate(s,start+1000000).allowed,false);
 assert.equal(reserveGate(s,start+86400000).allowed,true);
});
test('provider errors cool down the same location and no request before terms are enabled',async()=>{
 let now=start,calls=0;const store=new Store();
 const request=async()=>{calls++;return new Response(null,{status:500});};
 const make=enabled=>new WeatherService(store,{enabled,agent:'FeedMiao (feedmiao@gmail.com)',now:()=>now,request});
 assert.equal((await make('false').forecast(point)).status,503);assert.equal(calls,0);
 assert.equal((await make('true').forecast(point)).status,503);assert.equal(calls,1);
 now+=20000;assert.equal((await make('true').forecast(point)).status,503);assert.equal(calls,1);
 now+=15*60*1000;assert.equal((await make('true').forecast(point)).status,503);assert.equal(calls,2);
});
test('gateway accepts only weather endpoint, public health, allowed CORS and fresh sanitized internal request',async()=>{
 let calls=0;
 const env={MET_TERMS_ACCEPTED:'true',MET_USER_AGENT:'FeedMiao (feedmiao@gmail.com)',WEATHER_CACHE:{idFromName(name){assert.equal(name,'global-weather-v1');return name;},get(){return {async fetch(req){calls++;assert.equal(req.url,'https://weather.internal/forecast?lat=40.7&lon=8.6');assert.equal([...req.headers].length,0);return Response.json({source:'MET Norway'});}};}}};
 const req=(path,init)=>new Request('https://worker.test'+path,init);
 assert.equal((await gateway(req('/health'),env)).status,200);
 assert.equal((await gateway(req('/api/rss'),env)).status,404);
 assert.equal((await gateway(req('/api/weather-lite?lat=40.7&lon=8.6',{method:'POST'}),env)).status,405);
 assert.equal((await gateway(req('/api/weather-lite?lat=40.7&lon=8.6',{headers:{Origin:'https://evil.test'}}),env)).status,403);
 assert.equal((await gateway(req('/api/weather-lite?lat=40.7&lon=8.6'),{...env,MET_TERMS_ACCEPTED:'false'})).status,503);
 assert.equal(calls,0);
 const res=await gateway(req('/api/weather-lite?lat=40.73&lon=8.57',{headers:{Origin:'https://localhost',Cookie:'private',Authorization:'secret','CF-Connecting-IP':'192.0.2.3'}}),env);
 assert.equal(res.status,200);assert.equal(res.headers.get('Access-Control-Allow-Origin'),'https://localhost');assert.equal(res.headers.get('Access-Control-Expose-Headers'),'Retry-After');assert.equal(calls,1);
});
test('SQLite storage persists real gate, entries and global block; expired rows pruned safely',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {SqlStore}=await import('./store.mjs');
 const db=new DatabaseSync(':memory:');
 const sql={exec(q,...params){const statement=db.prepare(q);return {toArray:()=>statement.all(...params),...(q.startsWith('SELECT')?{}:(statement.run(...params),{}))};}};
 const storage={transactionSync(fn){db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}};
 try{
   const first=new SqlStore(sql,storage);
   first.put('active',{data:normalize(raw,start),expires:start+TTL,modified:null,retry:0});
   first.put('old',{data:null,expires:start-10*86400000,modified:null,retry:0});
   assert.equal(first.reserve(start).allowed,true);
   const second=new SqlStore(sql,storage);
   assert.equal(second.get('active').data.source,'MET Norway');
   assert.equal(second.get('old'),null);
   assert.equal(second.reserve(start+1).allowed,false);
   second.block(start+3600000);
   assert.equal(first.reserve(start+2000).allowed,false);
   assert.equal(first.reserve(start+3600001).allowed,true);
 } finally {db.close();}
});

test('default fetch uses the Worker global context rather than a class receiver',async()=>{
 const original=globalThis.fetch;
 try{
  let calls=0;
  globalThis.fetch=function(url,options){
   assert.equal(this,globalThis,'Cloudflare fetch requires its global receiver');
   assert.match(url,/api\.met\.no/);assert.match(options.headers.get('User-Agent'),/feedmiao@gmail.com/);
   calls++;return Promise.resolve(Response.json(raw));
  };
  const weather=new WeatherService(new Store(),{enabled:'true',agent:'FeedMiao (feedmiao@gmail.com)',now:()=>start});
  const result=await weather.forecast(point);
  assert.equal(result.status,200);assert.equal(calls,1);assert.equal((await result.json()).days.length,5);
 }finally{globalThis.fetch=original;}
});
