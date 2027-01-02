import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {weatherRefreshDelay,WEATHER_TTL,WEATHER_RETRY_DELAY} from '../src/lib/miaoWeather.ts';

test('weather refresh schedules the remaining milliseconds at the 12-hour boundary',()=>{
  const start=1_000_000_000;
  const responseAt=start+750;
  const oldInterval=start+WEATHER_TTL;
  assert.equal(weatherRefreshDelay(oldInterval,responseAt,start),750);
  assert.equal(weatherRefreshDelay(responseAt+WEATHER_TTL,responseAt,start),0);
  assert.equal(weatherRefreshDelay(responseAt,responseAt,start),WEATHER_TTL);
});
test('cache reuse and retries respect expiration and hourly minimum',()=>{
  const now=1_000_000_000;
  assert.equal(weatherRefreshDelay(now,null,null),0);
  assert.equal(weatherRefreshDelay(now,now-10*60_000,null),WEATHER_TTL-10*60_000);
  assert.equal(weatherRefreshDelay(now,now-WEATHER_TTL,now-12_000),WEATHER_RETRY_DELAY-12_000);
  assert.equal(weatherRefreshDelay(now,null,now-WEATHER_RETRY_DELAY),0);
  assert.equal(weatherRefreshDelay(now,now+1,now+1),0);
});
test('weather hook schedules against cache expiry and cleans up on visibility, network, or unmount',()=>{
  const source=readFileSync(new URL('../src/components/MiaoWeather.tsx',import.meta.url),'utf8');
  assert.match(source,/weatherRefreshDelay\(Date\.now\(\),latest\?\.at\?\?null,lastAttempt\)/);
  assert.match(source,/setTimeout\(\(\)=>void refresh\(\),delay\)/);
  assert.doesNotMatch(source,/setInterval\(refresh,WEATHER_TTL\)/);
  assert.match(source,/visibilityState!==['"]visible['"]/);
  assert.match(source,/navigator\.onLine===false/);
  assert.match(source,/controller\.abort\(\);window\.clearTimeout\(timer\);window\.clearTimeout\(requestTimeout\)/);
  assert.match(source,/busy=false;\s*if\(!controller\.signal\.aborted\)void refresh\(\)/);
});

test('forecast filters out yesterday using the device calendar day, without a network request',async()=>{
 const {localWeatherDate,localWeatherDayDelay,upcomingWeatherDays}=await import('../src/lib/miaoWeather.ts');
 const dates=['2027-01-01','2027-01-02','2027-01-03','2027-01-04','2027-01-05'].map(date=>({date,min:1,max:10,code:0}));
 const midnight=new Date(2027,0,2,0,0,0);
 assert.equal(localWeatherDate(midnight),'2027-01-02');
 assert.deepEqual(upcomingWeatherDays(dates,localWeatherDate(midnight)).map(d=>d.date),['2027-01-02','2027-01-03','2027-01-04','2027-01-05']);
 assert.equal(localWeatherDayDelay(new Date(2027,0,1,23,59,59)),1100);
 assert.deepEqual(upcomingWeatherDays(dates,'2027-01-06'),[]);
});
