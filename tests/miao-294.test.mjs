import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {approximatePlace,weatherMascot,fetchWeather,searchWeatherPlaces,readWeatherCache,writeWeatherCache,saveWeatherPlace} from '../src/lib/miaoWeather.ts';
import {initialLaunchExperience,completeLaunchExperience,markSetupPending} from '../src/lib/launchExperience.ts';
function storage(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
test('fresh install gets setup, interrupted setup resumes, upgrade sees changelog once',()=>{
 const s=storage();assert.equal(initialLaunchExperience('2.9.4',s),'setup');
 markSetupPending(s);s.setItem('sfoglia_theme_v2','auto');assert.equal(initialLaunchExperience('2.9.4',s),'setup');
 completeLaunchExperience('2.9.4',s);assert.equal(initialLaunchExperience('2.9.4',s),null);
 assert.equal(initialLaunchExperience('2.9.5',s),'changelog');
 const prior=storage();prior.setItem('sfoglia_local_feeds_v1','[]');assert.equal(initialLaunchExperience('2.9.4',prior),'changelog');
});
test('all nine weather cats map the expected WMO conditions',()=>{
 for(const [code,day,wind,id] of [[0,true,0,'sun'],[2,true,0,'partly'],[3,true,0,'cloudy'],[61,true,0,'rain'],[95,false,40,'thunder'],[73,true,0,'snow'],[0,false,0,'night'],[45,true,0,'fog'],[0,true,40,'wind']])assert.equal(weatherMascot(code,day,wind).id,id);
});
test('weather requests only rounded coordinates, reject malformed API data, cache is cleared on disable',async()=>{
 const original=globalThis.fetch;globalThis.localStorage=storage();
 try{
  const p=approximatePlace('Test',41.12345,12.98765);assert.deepEqual(p,{name:'Test',latitude:41.1,longitude:13});
  assert.throws(()=>approximatePlace('bad',100,0));
  const signal=new AbortController().signal;
  globalThis.fetch=async (url,options)=>{
   assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');assert.equal(options.signal,signal);
   const u=new URL(url,'https://feedmiao.example');if(u.pathname==='/api/weather-lite'){
    assert.equal(u.searchParams.get('lat'),'41.1');assert.equal(u.searchParams.get('lon'),'13');assert.ok(!url.includes('41.12345'));
    return Response.json({temperature:18,code:2,day:true,wind:5,at:Date.now(),source:'MET Norway',days:[{date:'2027-01-01',min:7,max:18,code:2}]});
   }
   assert.fail('Unexpected external request: '+url);
  };
  globalThis.window={Capacitor:{getPlatform:()=> 'android',isPluginAvailable:()=>true,Plugins:{FeedMiaoServices:{weatherSearch:async ({query})=>{assert.equal(query,'Test');return {places:[{name:'Test',latitude:41.12345,longitude:12.98765},{name:'Bad',latitude:999,longitude:9}]};}}}}};
  assert.deepEqual(await searchWeatherPlaces('Test',signal),[p]);
  delete globalThis.window;
  const result=await fetchWeather(p,signal);assert.equal(result.temperature,18);
  saveWeatherPlace(p);writeWeatherCache(p,result);assert.deepEqual(readWeatherCache(p),result);
  assert.equal(readWeatherCache({...p,name:'Different'}),null);
  saveWeatherPlace(null);assert.equal(readWeatherCache(p),null);
  globalThis.fetch=async()=>Response.json({current:{temperature_2m:'bad'}});
  await assert.rejects(fetchWeather(p,signal));
 }finally{globalThis.fetch=original;delete globalThis.localStorage;delete globalThis.window;}
});
test('27 approved icons bundled as WebP, no remote avatar image fetch',async()=>{
 for(const [dir,count] of [['miaoavatars',18],['miaometeo',9]]){
  const files=await readdir(new URL('../public/'+dir+'/',import.meta.url));assert.equal(files.length,count);
  for(const file of files){const b=await readFile(new URL('../public/'+dir+'/'+file,import.meta.url));assert.equal(b.subarray(8,12).toString(),'WEBP');assert.ok(b.length<30000);}
 }
 const avatar=await readFile(new URL('../src/components/MiaoAvatar.tsx',import.meta.url),'utf8');assert.match(avatar,/updateProfile\(user,\{photoURL:PREFIX/);assert.match(avatar,/src=\{'\/miaoavatars\/'/);
 const privacy=await readFile(new URL('../android/app/src/main/AndroidManifest.xml',import.meta.url),'utf8');assert.match(privacy,/ACCESS_COARSE_LOCATION/);assert.doesNotMatch(privacy,/ACCESS_FINE_LOCATION|ACCESS_BACKGROUND_LOCATION/);
});
