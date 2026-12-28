import test from 'node:test';
import assert from 'node:assert/strict';
import {CoverLookupBudget,collectCoverCandidates,jsonLdCoverValues,normalizeCoverCandidate,selectAlternativeCover} from '../src/lib/coverRecovery.ts';
import {recordCoverOutcome,imageDiagnosticCounters} from '../src/lib/diagnosticCounters.ts';
import {extractItemContentAndImage} from '../server.ts';

test('cover lookups are limited globally and per origin and renew after the window',()=>{
  let now=0;
  const budget=new CoverLookupBudget(4,2,1000,()=>now);
  assert.equal(budget.reserve('https://one.example/a'),true);
  assert.equal(budget.reserve('https://one.example/b'),true);
  assert.equal(budget.reserve('https://one.example/c'),false);
  assert.equal(budget.reserve('https://two.example/a'),true);
  assert.equal(budget.reserve('https://three.example/a'),true);
  assert.equal(budget.reserve('https://four.example/a'),false);
  assert.equal(budget.reserve('https://user:pass@one.example/a'),false);
  now=1000;
  assert.equal(budget.reserve('https://one.example/c'),true);
  budget.clear();
  assert.equal(budget.reserve('https://one.example/c'),true);
  assert.equal(budget.reserve('https://one.example/c'),true);
});

test('candidate collection resolves relative URLs, rejects unsuitable values and skips failed covers',()=>{
  const base='https://news.example/articles/post';
  const candidates=collectCoverCandidates(['data:image/png;base64,abc','https://user:pass@news.example/a.jpg','/pixel.gif','/clip.mp4','./main.jpg','./main.jpg','//cdn.example/alt.webp',...Array.from({length:10},(_,i)=>'/extra'+i+'.jpg')],base);
  assert.equal(candidates.length,6);
  assert.equal(candidates[0],'https://news.example/articles/main.jpg');
  assert.equal(candidates[1],'https://cdn.example/alt.webp');
  assert.equal(selectAlternativeCover(candidates,[candidates[0]]),candidates[1]);
  assert.equal(selectAlternativeCover(candidates,candidates),'');
  assert.equal(normalizeCoverCandidate('javascript:alert(1)',base),'');
});

test('bounded JSON-LD supports article images and ImageObject alternatives',()=>{
  const raw=JSON.stringify({'@graph':[{'@type':'Article',image:['/main.jpg',{contentUrl:'/large.jpg',url:'/small.jpg'}]}]});
  assert.deepEqual(collectCoverCandidates(jsonLdCoverValues(raw),'https://news.example/post'),['https://news.example/main.jpg','https://news.example/large.jpg','https://news.example/small.jpg']);
  assert.deepEqual(jsonLdCoverValues('invalid'),[]);
  assert.deepEqual(jsonLdCoverValues(' '.repeat(140001)),[]);
});

test('RSS HTML prefers srcset to low resolution placeholder src',()=>{
  const item={content:'<img src="/low.jpg" srcset="/small.jpg 320w, /large.jpg 1000w" width="640" height="360">'};
  assert.equal(extractItemContentAndImage(item,'https://news.example/post').imageUrl,'https://news.example/large.jpg');
});

test('cover diagnostics record failures and recovery without exposing source addresses',()=>{
  const before=imageDiagnosticCounters().totals;
  recordCoverOutcome('https://secret.example/private?token=hello','failed');
  recordCoverOutcome('https://secret.example/private','lookup');
  recordCoverOutcome('https://secret.example/private','recovered');
  const after=imageDiagnosticCounters();
  for(const key of ['failed','lookup','recovered'])assert.equal(after.totals[key],before[key]+1);
  assert.equal(after.sources[0].recovered,1);
  assert.doesNotMatch(JSON.stringify(after),/secret|private|token|hello/);
  for(let i=0;i<40;i++)recordCoverOutcome('https://origin'+i+'.example/a','loaded');
  assert.equal(imageDiagnosticCounters().sources.length,32);
  assert.ok(imageDiagnosticCounters().overflow.loaded>0);
});
