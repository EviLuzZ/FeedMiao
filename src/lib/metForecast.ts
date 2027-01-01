export type ForecastDay={date:string;min:number;max:number;code:number};
export type LiteForecast={temperature:number;code:number;day:boolean;wind:number;at:number;days:ForecastDay[];source:'MET Norway'};
export function metCode(symbol:unknown):number{
 const s=typeof symbol==='string'?symbol:'';
 if(s.includes('thunder'))return 95;
 if(s.includes('snow')||s.includes('sleet'))return 73;
 if(s.includes('rain'))return 61;
 if(s.includes('fog'))return 45;
 if(s.startsWith('clearsky'))return 0;
 if(s.startsWith('fair')||s.startsWith('partlycloudy'))return 2;
 return 3;
}
export function normalizeMetForecast(raw:unknown,now=Date.now()):LiteForecast{
 const series=(raw as {properties?:{timeseries?:unknown[]}})?.properties?.timeseries;
 if(!Array.isArray(series))throw Error('Invalid forecast');
 const dates=new Map<string,{temps:number[];codes:number[]}>();
 let current:LiteForecast|undefined;
 for(const entry of series as {time?:string;data?:{instant?:{details?:{air_temperature?:number;wind_speed?:number}};next_1_hours?:{summary?:{symbol_code?:string}};next_6_hours?:{summary?:{symbol_code?:string}}}}[]){
  if(!entry.time||!Number.isFinite(Date.parse(entry.time)))continue;
  const t=entry.data?.instant?.details?.air_temperature;
  if(typeof t!=='number'||!Number.isFinite(t))continue;
  const sym=entry.data?.next_1_hours?.summary?.symbol_code??entry.data?.next_6_hours?.summary?.symbol_code;
  const code=metCode(sym); const date=entry.time.slice(0,10);
  if(!current)current={temperature:t,code,day:!sym?.includes('_night'),wind:(entry.data?.instant?.details?.wind_speed??0)*3.6,at:now,days:[],source:'MET Norway'};
  const d=dates.get(date)??{temps:[],codes:[]};d.temps.push(t);if(sym)d.codes.push(code);dates.set(date,d);
 }
 if(!current)throw Error('Empty forecast');
 current.days=[...dates.entries()].sort(([a],[b])=>a.localeCompare(b)).slice(0,5).map(([date,d])=>({date,min:Math.round(Math.min(...d.temps)),max:Math.round(Math.max(...d.temps)),code:d.codes.includes(95)?95:d.codes.includes(73)?73:d.codes.includes(61)?61:d.codes.includes(45)?45:d.codes.filter(c=>c===0).length>d.codes.length/2?0:d.codes.includes(2)?2:3}));
 return current;
}
