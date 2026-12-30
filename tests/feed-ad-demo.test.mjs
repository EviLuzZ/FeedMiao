import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFeedRows,feedRowFocusIndex} from '../src/lib/feedAdSlots.ts';
const sample=n=>Array.from({length:n},(_,i)=>'article-'+i);
const slots=rows=>rows.filter(r=>r.kind==='ad').map(r=>r.afterArticle);
test('test banners only between articles at the chosen cadence',()=>{
  assert.deepEqual(slots(buildFeedRows(sample(9),10)),[]);
  assert.deepEqual(slots(buildFeedRows(sample(10),10)),[]);
  assert.deepEqual(slots(buildFeedRows(sample(11),10)),[10]);
  assert.deepEqual(slots(buildFeedRows(sample(25),10)),[10,20]);
  assert.deepEqual(slots(buildFeedRows(sample(25),8)),[8,16,24]);
  assert.deepEqual(slots(buildFeedRows(sample(25),12)),[12,24]);
});
test('disabled mode and keyboard article indexes remain unchanged',()=>{
  assert.equal(buildFeedRows(sample(25),0).length,25);
  const rows=buildFeedRows(sample(25),10);
  assert.equal(feedRowFocusIndex(rows,10),11);
  assert.equal(feedRowFocusIndex(rows,20),22);
  assert.equal(feedRowFocusIndex(rows,-1),-1);
  assert.deepEqual(rows.filter(r=>r.kind==='article').map(r=>r.item),sample(25));
});
