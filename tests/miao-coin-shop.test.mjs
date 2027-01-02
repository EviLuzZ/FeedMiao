import test from 'node:test';
import assert from 'node:assert/strict';
import {blankChest} from '../src/lib/miaoChest.ts';
import {COIN_PACKS,formatPackPrice,simulateCoinPack} from '../src/lib/miaoCoinShop.ts';

test('shop lists six approved packs and indicative euro prices in order',()=>{
 assert.deepEqual(COIN_PACKS.map(p=>[p.coins,p.cents]),[[50,99],[120,199],[300,499],[650,999],[1400,1999],[2200,2999]]);
 assert.equal(new Set(COIN_PACKS.map(p=>p.id)).size,6);
 assert.match(formatPackPrice(99),/^0,99\s+€$/);
});
test('only test mode can credit a valid coin pack without changing album data',()=>{
 const state={...blankChest(),coins:1000,counts:{1:2}};
 for(const pack of COIN_PACKS){
  assert.equal(simulateCoinPack(state,pack.id,false),state);
  const next=simulateCoinPack(state,pack.id,true);
  assert.equal(next.coins,1000+pack.coins);
  assert.equal(next.counts,state.counts);
  assert.equal(next.opened,state.opened);
 }
 assert.equal(state.coins,1000);
 assert.equal(simulateCoinPack(state,'invalid',true),state);
 const capped={...state,coins:99990};
 assert.equal(simulateCoinPack(capped,'p50',true),capped);
});
