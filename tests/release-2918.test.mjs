import test from 'node:test';
import assert from 'node:assert/strict';
import {needsNotificationSetup,markNotificationSetup} from '../src/lib/launchExperience.ts';
import {readFileSync} from 'node:fs';
test('notification setup decision persists independently of version',()=>{const map=new Map();const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};assert.equal(needsNotificationSetup(storage),true);markNotificationSetup(storage);assert.equal(needsNotificationSetup(storage),false);});
test('quest reveals all armor levels (locked until reached) and cloud status is centralized',()=>{const q=readFileSync('src/components/MiaoQuestView.tsx','utf8');assert.match(q,/length:MAX_QUEST_LEVEL/);assert.match(q,/disabled=\{locked\}/);assert.doesNotMatch(q,/quest\.sync/);assert.match(readFileSync('src/components/CloudSyncView.tsx','utf8'),/MiaoQuest/);});
