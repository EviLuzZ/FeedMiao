import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {normalizeMetForecast} from '../src/lib/metForecast.ts';
import {metProxy} from '../src/lib/metProxy.ts';
import {sanitizeDashboardPrefs,setDashboardModuleVisibility,moveVisibleDashboardSection} from '../src/lib/dashboardPrefs.ts';
import {WEATHER_TTL} from '../src/lib/miaoWeather.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('3.0 retires tracking without deleting stored legacy backup data',()=>{
 assert.ok(!existsSync(new URL('../src/components/AmazonView.tsx',import.meta.url)));
 const app=read('src/App.tsx'),server=read('server.ts'),native=read('android/app/src/main/java/app/sfoglia/rss/BackgroundCheckJobService.java');
 assert.doesNotMatch(app,/fetchAmazonProduct|refreshAllAmazonProducts|renderAmazon/);
 assert.match(app,/amazonProducts: \[\]/);
 assert.match(server,/app.use\('\/api\/amazon',[^\n]*410/);
 assert.doesNotMatch(server,/app.post\('\/api\/amazon/);
 assert.doesNotMatch(native,/checkAmazon|extractAmazonPrice/);
 assert.match(native,/incoming.remove\("amazonProducts"\)/);
 assert.match(read('src/lib/amazon.ts'),/export function loadAmazonProducts/);
 assert.doesNotMatch(read('src/lib/amazon.ts'),/fetchAmazonProduct|submitAmazonCaptcha|openNativeAmazonVerification/);
});

test('Oggi can add, reposition and hide the weather module while obsolete slots disappear',()=>{
 let p=sanitizeDashboardPrefs({visibleSections:{amazon:true},sectionOrder:['amazon','highlights','unread']});
 assert.ok(!p.sectionOrder.includes('amazon'));assert.equal(p.visibleSections.weather,false);
 p=setDashboardModuleVisibility(p,'weather',true);
 assert.equal(p.sectionOrder.at(-1),'weather');
 const before=p.sectionOrder.filter(id=>p.visibleSections[id]).indexOf('weather');
 p=moveVisibleDashboardSection(p,'weather',-1);
 assert.equal(p.sectionOrder.filter(id=>p.visibleSections[id]).indexOf('weather'),before-1);
 p=setDashboardModuleVisibility(p,'weather',false);
 assert.equal(p.visibleSections.weather,false);
 assert.equal(WEATHER_TTL,43_200_000);
 assert.match(read('src/components/TodayView.tsx'),/aria-label="Apri MiaoMeteo Lite"/);
 assert.doesNotMatch(read('src/components/BottomNavV2.tsx'),/Meteo|Amazon/);
});

const fixture={properties:{timeseries:Array.from({length:6},(_,i)=>({time:`2027-01-0${i+1}T12:00:00Z`,data:{instant:{details:{air_temperature:12+i,wind_speed:3}},next_1_hours:{summary:{symbol_code:'partlycloudy_day'}}}}))}};
test('forecast normalizes only five dates and converts wind to km/h',()=>{
 const f=normalizeMetForecast(fixture,1_000);
 assert.equal(f.days.length,5);assert.equal(f.temperature,12);assert.ok(Math.abs(f.wind-10.8)<0.001);assert.equal(f.source,'MET Norway');
});

test('MET requires configuration, rounds coordinates and shares forecast cache',async()=>{
 const originalFetch=globalThis.fetch;
 const env={terms:process.env.MET_TERMS_ACCEPTED,agent:process.env.MET_USER_AGENT};
 const response=()=>({code:200,body:null,status(c){this.code=c;return this;},json(body){this.body=body;return this;},setHeader(){}});
 let calls=0;
 try{
  delete process.env.MET_TERMS_ACCEPTED;delete process.env.MET_USER_AGENT;
  globalThis.fetch=async()=>{calls++;assert.fail('provider called before activation');};
  const disabled=response();await metProxy({query:{lat:'41.123',lon:'12.987'}},disabled);assert.equal(disabled.code,503);assert.equal(calls,0);
  process.env.MET_TERMS_ACCEPTED='true';process.env.MET_USER_AGENT='FeedMiao-test/3.0';
  globalThis.fetch=async(url,options)=>{calls++;assert.match(url,/lat=41.1&lon=13.0$/);assert.equal(options.headers['User-Agent'],'FeedMiao-test/3.0');return Response.json(fixture);};
  const first=response(),second=response();
  await metProxy({query:{lat:'41.123',lon:'12.987'}},first);
  await metProxy({query:{lat:'41.104',lon:'13.01'}},second);
  assert.equal(first.code,200);assert.deepEqual(first.body,second.body);assert.equal(calls,1);
 }finally{
  globalThis.fetch=originalFetch;
  for(const [key,value] of [['MET_TERMS_ACCEPTED',env.terms],['MET_USER_AGENT',env.agent]]){if(value===undefined)delete process.env[key];else process.env[key]=value;}
 }
});
