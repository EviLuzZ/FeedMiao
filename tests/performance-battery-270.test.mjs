import test from 'node:test';
import assert from 'node:assert/strict';
import { createForegroundRefreshScheduler } from '../src/lib/networkAvailability.ts';
import { nextDigestDelay } from '../src/lib/digestSchedule.ts';
import { countBackgroundWake,getDiagnosticCounters } from '../src/lib/diagnosticCounters.ts';

function clock(onlyAmazon=false){
  let now=0,last=0,amazonAt=30*60_000,online=true,visible=true,id=0,news=0,amazon=0;
  let hasNews=!onlyAmazon,hasAmazon=true;
  const timers=new Map(),wakes=[];
  const scheduler=createForegroundRefreshScheduler({intervalMs:5*60_000,now:()=>now,lastAttempt:()=>last,
    visible:()=>visible,online:()=>online,hasNewsWork:()=>hasNews,nextAmazonAt:()=>hasAmazon?amazonAt:null,
    refresh:()=>{news++;last=now;},checkAmazon:()=>{amazon++;amazonAt=now+30*60_000;},onWake:event=>wakes.push(event),
    setTimer:(fn,delay)=>{timers.set(++id,{fn,at:now+delay});return id;},clearTimer:i=>timers.delete(i)});
  const advance=ms=>{const target=now+ms;while(timers.size){const [i,t]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(t.at>target)break;now=t.at;timers.delete(i);t.fn();}now=target;};
  return {scheduler,timers,wakes,advance,counts:()=>({news,amazon}),next:()=>[...timers.values()][0]?.at,
    setOnline:v=>{online=v;v?scheduler.online():scheduler.offline();},setVisible:v=>{visible=v;scheduler.visibility();},disableAmazon:()=>{hasAmazon=false;},disableNews:()=>{hasNews=false;}};
}

test('Amazon-only scheduler sleeps until the actual price deadline, not every five minutes',()=>{
  const c=clock(true);
  c.scheduler.start();assert.equal(c.next(),30*60_000);
  c.advance(29*60_000);assert.deepEqual(c.counts(),{news:0,amazon:0});assert.equal(c.wakes.length,0);
  c.advance(60_000);assert.deepEqual(c.counts(),{news:0,amazon:1});assert.equal(c.next(),60*60_000);
  c.scheduler.stop();assert.equal(c.timers.size,0);
});
test('news and price checks share deadlines without polling prices at news interval',()=>{
  const c=clock();
  c.scheduler.start();c.advance(30*60_000);assert.deepEqual(c.counts(),{news:6,amazon:1});assert.equal(c.timers.size,1);
  c.setVisible(false);c.advance(30*60_000);assert.deepEqual(c.counts(),{news:6,amazon:1});assert.equal(c.timers.size,0);
  c.setVisible(true);assert.deepEqual(c.counts(),{news:7,amazon:2});assert.equal(c.timers.size,1);
  c.scheduler.stop();
});
test('offline reconnect renews news once but does not force premature price checks',()=>{
  const c=clock();c.scheduler.start();c.setOnline(false);c.advance(10*60_000);assert.equal(c.timers.size,0);
  c.setOnline(true);c.setOnline(true);c.advance(1500);assert.deepEqual(c.counts(),{news:1,amazon:0});
  assert.equal(c.wakes.filter(x=>x==='reconnect').length,1);c.scheduler.stop();
});
test('no enabled work has no periodic timer',()=>{
  const c=clock(true);c.disableAmazon();c.scheduler.start();assert.equal(c.timers.size,0);c.scheduler.stop();
});
test('digest sleeps until scheduled wall time, then next day after delivery',()=>{
  const settings={hour:8,minute:30,lastSentDate:''};
  const now=new Date(2026,11,29,1,0,0);
  assert.equal(nextDigestDelay(settings,now),450*60_000);
  const due=new Date(2026,11,29,8,30,0);
  assert.equal(nextDigestDelay(settings,due),60_000);
  assert.equal(nextDigestDelay(settings,due,true),24*60*60_000);
  const evening=new Date(2026,11,29,23,30,0);
  assert.equal(nextDigestDelay({...settings,lastSentDate:'2026-12-29'},evening),9*60*60_000);
});
test('diagnostic counters record only aggregate planned work',()=>{
  const before=getDiagnosticCounters().scheduledWork;
  countBackgroundWake('news');countBackgroundWake('digest');
  const after=getDiagnosticCounters().scheduledWork;
  assert.equal(after.news,before.news+1);assert.equal(after.digest,before.digest+1);
  assert.deepEqual(Object.keys(after).sort(),['amazon','digest','news','reconnect']);
});
