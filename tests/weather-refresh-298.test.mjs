import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {weatherRefreshDelay,WEATHER_TTL,WEATHER_RETRY_DELAY} from '../src/lib/miaoWeather.ts';

test('weather refresh schedules the remaining milliseconds at the configured cache boundary',()=>{
  const start=1_000_000_000;
  const responseAt=start+750;
  const oldInterval=start+WEATHER_TTL;
  assert.equal(weatherRefreshDelay(oldInterval,responseAt,start),750);
  assert.equal(weatherRefreshDelay(responseAt+WEATHER_TTL,responseAt,start),0);
  assert.equal(weatherRefreshDelay(responseAt,responseAt,start),WEATHER_TTL);
});
test('cache reuse and retries respect expiration and five-minute minimum',()=>{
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
