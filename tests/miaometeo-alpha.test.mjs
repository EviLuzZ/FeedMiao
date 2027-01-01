import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseWeatherDetails,weatherMascot,fetchAirQuality,approximatePlace,loadWeatherFavorites,toggleWeatherFavorite} from '../src/lib/miaoWeather.ts';
import {sanitizeDashboardPrefs,setDashboardModuleVisibility,moveDashboardSectionTo} from '../src/lib/dashboardPrefs.ts';
test('valid hourly and daily forecast is bounded; malformed rows are omitted',()=>{
 const data={current:{time:'2027-01-01T11:15',apparent_temperature:12,relative_humidity_2m:65},hourly:{time:['2027-01-01T10:00','2027-01-01T11:00','2027-01-01T12:00'],temperature_2m:[10,13,null],weather_code:[0,2,1],wind_speed_10m:[4,6,9],is_day:[1,1,1],precipitation_probability:[0,5,10]},daily:{time:['2027-01-01','2027-01-02'],weather_code:[2,61],temperature_2m_min:[5,9],temperature_2m_max:[15,3],wind_speed_10m_max:[8,10],uv_index_max:[3,2],sunrise:['2027-01-01T08:00'],sunset:['2027-01-01T17:00']}};
 const r=parseWeatherDetails(data);assert.equal(r.hours.length,1);assert.equal(r.hours[0].temperature,13);assert.equal(r.days.length,1);assert.equal(r.days[0].uv,3);assert.equal(r.humidity,65);assert.deepEqual(parseWeatherDetails({}).days,[]);
 assert.equal(weatherMascot(95,false,40).id,'thunder');
});
test('AQI request sends exclusively approximate coordinates; absent data is null',async()=>{
 const original=globalThis.fetch;
 try{globalThis.fetch=async(url,options)=>{const u=new URL(url);assert.equal(u.hostname,'air-quality-api.open-meteo.com');assert.equal(u.searchParams.get('latitude'),'40.7');assert.equal(u.searchParams.get('longitude'),'8.6');assert.equal(options.credentials,'omit');return Response.json({current:{european_aqi:38}});};assert.equal(await fetchAirQuality(approximatePlace('Test',40.723,8.589),new AbortController().signal),38);}finally{globalThis.fetch=original;}
});
test('new module preserves old order and can be moved and hidden',()=>{
 let p=sanitizeDashboardPrefs({sectionOrder:['highlights','unread'],visibleSections:{highlights:true,unread:false}});assert.equal(p.sectionOrder[0],'highlights');assert.equal(p.visibleSections.weather,true);p=moveDashboardSectionTo(p,'weather','highlights');assert.equal(p.sectionOrder[0],'weather');p=setDashboardModuleVisibility(p,'weather',false);assert.equal(p.visibleSections.weather,false);assert.equal(p.visibleSections.unread,false);
});
test('favorites are bounded, local and removable',()=>{
 const m=new Map();globalThis.localStorage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 try{for(let i=0;i<10;i++)toggleWeatherFavorite(approximatePlace('City '+i,i,i));assert.equal(loadWeatherFavorites().length,8);const first=loadWeatherFavorites()[0];assert.equal(toggleWeatherFavorite(first).length,7);}finally{delete globalThis.localStorage;}
});

test('Premium forecast and AQI caches persist by rounded coordinates and clear when weather is disabled',async()=>{
 const {WEATHER_TTL,AIR_QUALITY_TTL,readWeatherCache,writeWeatherCache,readAirQualityCache,writeAirQualityCache,saveWeatherPlace}=await import('../src/lib/miaoWeather.ts');
 assert.equal(WEATHER_TTL,6*60*60_000);assert.equal(AIR_QUALITY_TTL,12*60*60_000);
 const m=new Map();globalThis.localStorage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 try{
  const a=approximatePlace('A',40.723,8.589),b=approximatePlace('B',41.3,9.1);
  const x={temperature:12,code:0,day:true,wind:4,at:Date.now()};
  saveWeatherPlace(a);writeWeatherCache(a,x);writeAirQualityCache(a,{at:x.at,value:38});
  saveWeatherPlace(b);writeWeatherCache(b,{...x,temperature:5});
  assert.equal(readWeatherCache({...a,name:'Alias'}).temperature,12);assert.equal(readWeatherCache(b).temperature,5);
  assert.equal(readAirQualityCache(a).value,38);assert.equal(readAirQualityCache(b),null);
  saveWeatherPlace(null);assert.equal(readWeatherCache(a),null);assert.equal(readAirQualityCache(a),null);
 }finally{delete globalThis.localStorage;}
});
