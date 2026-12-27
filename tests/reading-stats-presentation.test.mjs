import test from 'node:test';
import assert from 'node:assert/strict';
import { sessionsInRange, buildReadingTrend } from '../src/lib/readingStatsPresentation.ts';

const now = new Date(2026, 11, 27, 16);
const session = (daysAgo, durationSec, hour=10) => {
  const d = new Date(2026, 11, 27, hour);
  d.setDate(d.getDate()-daysAgo);
  return {startedAt:d.toISOString(),durationSec};
};
const records = [session(0,60),session(6,120),session(7,180),session(29,240),session(30,300),session(100,360),session(0,999,23),{startedAt:'invalid',durationSec:999}];

test('calendar periods include today, exclude future dates and match chart totals',()=>{
  for (const [range,total] of [['7d',180],['30d',600],['all',1260]]) {
    assert.equal(sessionsInRange(records,range,now).reduce((sum,s)=>sum+s.durationSec,0),total);
    assert.equal(buildReadingTrend(records,range,now).reduce((sum,s)=>sum+s.seconds,0),total);
  }
  assert.equal(buildReadingTrend(records,'7d',now).length,7);
  assert.equal(buildReadingTrend(records,'30d',now).length,6);
  assert.ok(buildReadingTrend(records,'all',now).length<=7);
});
test('empty periods produce valid zero bars',()=>{
  assert.equal(buildReadingTrend([],'7d',now).length,7);
  assert.ok(buildReadingTrend([],'all',now).every(d=>d.seconds===0));
});
