import test from 'node:test';
import assert from 'node:assert/strict';
import {isAmazonRefreshTargetCurrent,isAmazonObservationCurrent} from '../src/lib/amazonRefreshGuard.ts';

const product = {id:'p',url:'https://amazon.it/dp/B000000001',addedAt:'2026-12-27T09:00:00Z',
  currentPrice:100,lastCheckedAt:'2026-12-27T10:00:00Z'};

test('a concurrent manual or Android background update invalidates an earlier in-flight refresh',()=>{
  assert.equal(isAmazonRefreshTargetCurrent(product,{...product}),true);
  assert.equal(isAmazonRefreshTargetCurrent(product,{...product,notifyOnAnyDrop:false}),true);
  assert.equal(isAmazonRefreshTargetCurrent(product,{...product,currentPrice:80,lastCheckedAt:'2026-12-27T10:01:00Z'}),false);
  assert.equal(isAmazonRefreshTargetCurrent(product,{...product,currentPrice:80}),false);
});
test('a removed, replaced or relinked product cannot receive an old request result',()=>{
  assert.equal(isAmazonRefreshTargetCurrent(product,undefined),false);
  assert.equal(isAmazonRefreshTargetCurrent(product,{...product,addedAt:'2026-12-27T11:00:00Z'}),false);
  assert.equal(isAmazonRefreshTargetCurrent(product,{...product,url:'https://amazon.it/dp/B000000002'}),false);
});
test('cached and older price observations cannot replace more recent readings',()=>{
  assert.equal(isAmazonObservationCurrent(product,'2026-12-27T09:30:00Z'),false);
  assert.equal(isAmazonObservationCurrent(product,'2026-12-27T10:00:00Z'),true);
  assert.equal(isAmazonObservationCurrent(product,'2026-12-27T10:30:00Z'),true);
  assert.equal(isAmazonObservationCurrent({...product,lastCheckedAt:null},'2026-12-27T08:30:00Z'),false);
  assert.equal(isAmazonObservationCurrent(product,'invalid'),false);
  assert.equal(isAmazonObservationCurrent(undefined,'2026-12-27T10:30:00Z'),false);
});

test('native bridge ignores malformed price readings before they reach the history',async()=>{
  const {drainNativeBackgroundEvents}=await import('../src/lib/notifications.ts');
  const valid={productId:'p',price:80,recordedAt:'2026-12-27T10:01:00Z',isDrop:true};
  globalThis.window={SfogliaNative:{drainBackgroundEvents:()=>JSON.stringify({amazonUpdates:[
    valid,{...valid,recordedAt:'invalid'},{...valid,recordedAt:null},{...valid,price:0},{...valid,isDrop:'false'}
  ]})}};
  try{assert.deepEqual(drainNativeBackgroundEvents().amazonUpdates,[valid]);}finally{delete globalThis.window;}
});
