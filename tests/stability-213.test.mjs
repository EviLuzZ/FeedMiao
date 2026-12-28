import test from 'node:test';
import assert from 'node:assert/strict';
import {failedYouTubeChannels,shouldRetryYouTube,mergeYouTubeVideos} from '../src/lib/youtube.ts';
import {recordDiagnosticError,getRecentDiagnosticErrors,recordScrollFrame,getScrollMetrics} from '../src/lib/diagnosticCounters.ts';
import {ResourceCache} from '../src/lib/resourceBudget.ts';
test('YouTube missing responses retain cache; retry only transient failures',()=>{
  const failed=failedYouTubeChannels(['a','b','c'],[{feedId:'a',ok:true,count:0},{feedId:'b',ok:false,count:0,error:'HTTP 503'}]);
  assert.deepEqual(failed.map(x=>x.feedId),['b','c']);
  assert.ok(shouldRetryYouTube(failed[0].error));
  assert.ok(shouldRetryYouTube('Tempo scaduto'));
  for(const reason of ['HTTP 429','HTTP 403','HTTP 404','XML non valido',undefined])assert.equal(shouldRetryYouTube(reason),false);
  const old=['a','b','c','removed'].map(channelId=>({videoId:channelId,channelId,channelTitle:'Channel',title:'Video',description:'',thumbnailUrl:'',publishedAt:'2026-01-01',url:'https://example.com'}));
  assert.deepEqual(mergeYouTubeVideos(old,[],['a','b','c'],failed.map(x=>x.feedId)).map(v=>v.channelId),['b','c']);
});
test('technical diagnostics bound samples and never export raw errors',()=>{
  for(let i=0;i<55;i++)recordDiagnosticError('youtube','HTTP 503 https://secret.example/private?token=abc');
  const errors=getRecentDiagnosticErrors();
  assert.equal(errors.length,50);
  assert.deepEqual(errors[0],{kind:'youtube',category:'http',httpStatus:503});
  assert.doesNotMatch(JSON.stringify(errors),/secret|token|https/);
  const before=getScrollMetrics();
  recordScrollFrame(16);recordScrollFrame(40);recordScrollFrame(1000);
  assert.equal(getScrollMetrics().sampledFrames-before.sampledFrames,2);
  assert.equal(getScrollMetrics().slowFrames-before.slowFrames,1);
});
test('cache metrics distinguish hits, misses and expired entries',()=>{
  let now=0;const cache=new ResourceCache(2,100,()=>now);
  cache.set('a',1,10,5);assert.equal(cache.get('a'),1);assert.equal(cache.get('missing'),undefined);
  now=11;assert.equal(cache.get('a'),undefined);
  assert.deepEqual(cache.metrics,{hits:1,misses:2});assert.equal(cache.weight,0);
});
