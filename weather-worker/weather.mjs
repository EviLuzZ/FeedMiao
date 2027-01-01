// FeedMiao MiaoMeteo Lite. No arbitrary proxy URLs, accounts, API keys or personal data.
export const TTL = 12 * 60 * 60 * 1000;
const UPSTREAM_CAP = 1000;
const GAP = 1000;
const FAIL_COOLDOWN = 15 * 60 * 1000;
const MAX_PENDING = 5;
const DAY_MS = 86400000;
const SERVICE = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const ORIGINS = new Set(['https://localhost','http://localhost','capacitor://localhost']);
const codeFor = symbol => {
  const s = typeof symbol === 'string' ? symbol : '';
  return s.includes('thunder') ? 95 : s.includes('snow') || s.includes('sleet') ? 73 :
    s.includes('rain') ? 61 : s.includes('fog') ? 45 : s.startsWith('clearsky') ? 0 :
    s.startsWith('fair') || s.startsWith('partlycloudy') ? 2 : 3;
};
const rounded = n => (Math.round(n*10)/10 || 0).toFixed(1);
export function coordinates(url) {
  const q = url.searchParams;
  if (q.getAll('lat').length!==1 || q.getAll('lon').length!==1 ||
      [...q.keys()].some(k=>k!=='lat'&&k!=='lon')) return null;
  const valid = s => typeof s==='string' && s.length<=20 && /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s);
  const a=q.get('lat'),b=q.get('lon');
  if (!valid(a)||!valid(b)) return null;
  const lat=Number(a),lon=Number(b);
  if (!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180) return null;
  return {lat:rounded(lat),lon:rounded(lon),key:rounded(lat)+','+rounded(lon)};
}
export function normalize(raw, now) {
  const series=raw?.properties?.timeseries;
  if(!Array.isArray(series) || series.length>400) throw Error('Invalid forecast');
  const dates=new Map();
  let current;
  for(const entry of series) {
    if(typeof entry?.time!=='string'||!Number.isFinite(Date.parse(entry.time))) continue;
    const t=entry.data?.instant?.details?.air_temperature;
    if(typeof t!=='number'||!Number.isFinite(t)) continue;
    const symbol=entry.data?.next_1_hours?.summary?.symbol_code??entry.data?.next_6_hours?.summary?.symbol_code;
    const c=codeFor(symbol),date=entry.time.slice(0,10),w=entry.data?.instant?.details?.wind_speed;
    if(!current) current={temperature:t,code:c,day:!(typeof symbol==='string'&&symbol.includes('_night')),wind:Number.isFinite(w)?w*3.6:0,at:now,days:[],source:'MET Norway'};
    const d=dates.get(date)??{temps:[],codes:[]};d.temps.push(t);if(typeof symbol==='string'&&symbol)d.codes.push(c);dates.set(date,d);
  }
  if(!current)throw Error('Empty forecast');
  current.days=[...dates.entries()].sort(([a],[b])=>a.localeCompare(b)).slice(0,5).map(([date,d])=>({
    date,min:Math.round(Math.min(...d.temps)),max:Math.round(Math.max(...d.temps)),
    code:d.codes.includes(95)?95:d.codes.includes(73)?73:d.codes.includes(61)?61:d.codes.includes(45)?45:d.codes.filter(c=>c===0).length>d.codes.length/2?0:d.codes.includes(2)?2:3
  }));
  return current;
}
function json(value,status=200,extra={}) {
  return new Response(JSON.stringify(value),{status,headers:{
    'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra
  }});
}
const failure=(status=503,retry=60)=>json({error:status===429?'Riprova più tardi':'Meteo non disponibile'},status,{'Retry-After':String(retry)});
const secondsUntil=(until,now)=>Math.max(1,Math.ceil((until-now)/1000));
function retryAfter(header,now) {
  if(!header)return 3600000;
  const n=Number(header);
  if(Number.isFinite(n)&&n>=0)return Math.max(3600000,n*1000);
  return Math.max(3600000,(Date.parse(header)||now)-now);
}
function expiry(headers,now) {
  return Math.max(now+TTL,Date.parse(headers.get('Expires')??'')||0);
}
// Pure gate policy, persisted in a single SQLite Durable Object.
export function reserveGate(previous,now) {
  const day=Math.floor(now/DAY_MS);
  const state={day,count:previous?.day===day?previous.count:0,next:previous?.next??0,blocked:previous?.blocked??0};
  if(state.blocked>now) return {state,allowed:false,retry:secondsUntil(state.blocked,now)};
  if(state.count>=UPSTREAM_CAP) return {state,allowed:false,retry:secondsUntil((day+1)*DAY_MS,now)};
  if(state.next>now) return {state,allowed:false,retry:secondsUntil(state.next,now)};
  return {state:{...state,count:state.count+1,next:now+GAP},allowed:true,retry:0};
}

// One service instance, globally shared persistent cache and rate gate. No user identifiers.
export class WeatherService {
  constructor(store,{agent,enabled,request=(input,init)=>globalThis.fetch(input,init),now=Date.now}={}) {
    this.store=store;this.agent=typeof agent==='string'?agent.trim():'';
    this.enabled=enabled==='true';
    // Workers fetch must run in its global context, not as a WeatherService method.
    this.request=(input,init)=>request(input,init);this.now=now;this.pending=new Map();
  }
  async forecast(point) {
    if(!this.enabled||!this.agent)return failure();
    const now=this.now(),old=this.store.get(point.key);
    if(old?.data&&old.expires>now)return json(old.data);
    if(old?.retry>now)return failure(503,secondsUntil(old.retry,now));
    let task=this.pending.get(point.key);
    if(!task) {
      if(this.pending.size>=MAX_PENDING)return failure(429);
      const gate=this.store.reserve(now);
      if(!gate.allowed)return failure(429,gate.retry);
      task=this.refresh(point,old);
      this.pending.set(point.key,task);
    }
    try {
      const result=await task;
      return result.data?json(result.data):failure(result.status,result.retry);
    } finally { if(this.pending.get(point.key)===task)this.pending.delete(point.key); }
  }
  async refresh(point,old) {
    const headers=new Headers({
      'User-Agent':this.agent,'Accept':'application/json',
      // Use Cloudflare's documented Worker client IP, never the device's IP.
      'CF-Connecting-IP':'2a06:98c0:3600::103'
    });
    if(old?.modified)headers.set('If-Modified-Since',old.modified);
    try {
      const response=await this.request(SERVICE+'?lat='+point.lat+'&lon='+point.lon,{
        method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'
      });
      const now=this.now();
      if(response.status===403||response.status===429) {
        const delay=retryAfter(response.headers.get('Retry-After'),now);
        this.store.block(now+delay);
        return {status:429,retry:secondsUntil(now+delay,now)};
      }
      const expires=expiry(response.headers,now);
      let record;
      if(response.status===304&&old?.data)record={...old,data:{...old.data,at:now},expires,retry:0};
      else {
        if(!response.ok)throw Error('Provider response');
        if(Number(response.headers.get('Content-Length')||0)>1000000)throw Error('Oversize response');
        const body=await response.text();
        if(body.length>1000000)throw Error('Oversize response');
        record={data:normalize(JSON.parse(body),now),expires,modified:response.headers.get('Last-Modified'),retry:0};
      }
      this.store.put(point.key,record);
      return {data:record.data};
    } catch {
      const now=this.now();
      this.store.put(point.key,{data:old?.data??null,expires:old?.expires??0,modified:old?.modified??null,retry:now+FAIL_COOLDOWN});
      return {status:503,retry:FAIL_COOLDOWN/1000};
    }
  }
}
function withCors(response,origin) {
  const headers=new Headers(response.headers);
  if(origin&&ORIGINS.has(origin))headers.set('Access-Control-Allow-Origin',origin);
  headers.set('Vary','Origin');
  headers.set('Access-Control-Allow-Methods','GET, OPTIONS');
  // Retry-After is not a CORS-safelisted response header: allow Android WebView to honor it.
  if(origin&&ORIGINS.has(origin))headers.set('Access-Control-Expose-Headers','Retry-After');
  return new Response(response.body,{status:response.status,headers});
}
// Public gateway only accepts weather requests, with no arbitrary URL or incoming header forwarding.
export async function gateway(request,env) {
  const url=new URL(request.url),origin=request.headers.get('Origin');
  if(origin&&!ORIGINS.has(origin))return json({error:'Origin non autorizzato'},403);
  const reply=(value,status=200)=>withCors(json(value,status),origin);
  if(request.method==='OPTIONS')return withCors(new Response(null,{status:204}),origin);
  if(request.method!=='GET')return reply({error:'Metodo non consentito'},405);
  if(url.pathname==='/health')return reply({status:'ok',service:'FeedMiao MiaoMeteo Lite',provider:'MET Norway',revision:'fetch-context-v3'});
  if(url.pathname!=='/api/weather-lite')return reply({error:'Endpoint non disponibile'},404);
  const p=coordinates(url);
  if(!p)return reply({error:'Coordinate non valide'},400);
  if(env.MET_TERMS_ACCEPTED!=='true'||!env.MET_USER_AGENT?.trim())return withCors(failure(),origin);
  try{
    const id=env.WEATHER_CACHE.idFromName('global-weather-v1');
    const stub=env.WEATHER_CACHE.get(id);
    // Construct a new request: cookies, Authorization, device address and request headers are not passed.
    const response=await stub.fetch(new Request('https://weather.internal/forecast?lat='+p.lat+'&lon='+p.lon));
    return withCors(response,origin);
  }catch{return withCors(failure(),origin);}
}
