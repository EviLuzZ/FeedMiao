import test from 'node:test';
import assert from 'node:assert/strict';
import {createQuestSandbox,setSandboxLevel,sandboxLevel,sandboxXP,setSandboxProfile,simulateSandboxReads,addSandboxCoins} from '../src/lib/miaoQuestSandbox.ts';
import {blankQuest,setQuestProfile,totalXP,threshold,MAX_QUEST_LEVEL} from '../src/lib/miaoQuest.ts';
import {purchaseChest,normalizeChest} from '../src/lib/miaoChest.ts';

test('sandbox starts fresh, can preview all levels and never modifies a real account',()=>{
 const real=setQuestProfile(blankQuest(),'Miao Reale');
 const copy=JSON.stringify(real);
 let testState=createQuestSandbox();
 assert.equal(testState.quest.profile.nickname,'Miao Test');
 assert.equal(sandboxLevel(testState),1);assert.equal(testState.chest.coins,1000);
 testState=setSandboxLevel(testState,100);assert.equal(sandboxXP(testState),threshold(MAX_QUEST_LEVEL));assert.equal(sandboxLevel(testState),100);
 testState=setSandboxProfile(testState,'Miao Prova',100);
 assert.equal(testState.quest.profile.avatar,100);
 testState=setSandboxLevel(testState,50);assert.equal(testState.quest.profile.avatar,0);assert.equal(sandboxLevel(testState),50);
 testState=setSandboxProfile(testState,'Miao Prova',100);assert.equal(testState.quest.profile.avatar,50);
 assert.equal(JSON.stringify(real),copy);
});

test('simulated reading, earned XP, shop purchases and reset all remain in disposable memory',()=>{
 let s=createQuestSandbox();
 s=simulateSandboxReads(s,new Date('2027-01-03T10:00:00Z'));assert.ok(totalXP(s.quest)>0);assert.ok(sandboxLevel(s)>=2);
 const spent=purchaseChest(s.chest,'legendary',()=>0);assert.equal(spent.coins,800);
 s={...s,chest:spent};assert.equal(Object.values(s.chest.opened)[0].length,5);
 assert.equal(addSandboxCoins(s).chest.coins,1800);
 const fresh=createQuestSandbox();assert.equal(fresh.chest.coins,1000);assert.deepEqual(fresh.chest.opened,{});assert.equal(totalXP(fresh.quest),0);
 assert.deepEqual(normalizeChest(spent),spent);
});
