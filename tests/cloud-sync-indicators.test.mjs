import test from 'node:test';
import assert from 'node:assert/strict';
import {collectionIndicator,collectionMatches,questIndicator} from '../src/lib/cloudSyncIndicators.ts';

test('icons never imply success without a verified matching snapshot',()=>{
 assert.equal(collectionIndicator('synced',false,true,true),'unverified');
 assert.equal(collectionIndicator('synced',true,false,true),'pending');
 assert.equal(collectionIndicator('synced',true,false,false),'paused');
 assert.equal(collectionIndicator('synced',true,true,false),'synced');
 assert.equal(collectionIndicator('syncing',true,true,true),'syncing');
 assert.equal(collectionIndicator('error',true,true,true),'error');
});
test('a change, deletion or capped item cannot appear synced',()=>{
 const confirmed=new Map([['a','old']]);
 assert.equal(collectionMatches(new Map([['a',{sig:'old'}]]),confirmed,1),true);
 assert.equal(collectionMatches(new Map([['a',{sig:'new'}]]),confirmed,1),false);
 assert.equal(collectionMatches(new Map(),confirmed,0),false);
 assert.equal(collectionMatches(new Map([['a',{sig:'old'}]]),confirmed,2),false);
});
test('quest has its own cloud status',()=>{
 assert.equal(questIndicator('Sincronizzato'),'synced');
 assert.equal(questIndicator('Progressi locali'),'pending');
 assert.equal(questIndicator('Da configurare'),'unverified');
 assert.equal(questIndicator('Non disponibile'),'error');
});
