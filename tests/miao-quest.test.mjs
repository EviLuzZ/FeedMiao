import test from 'node:test';
import assert from 'node:assert/strict';
import {blankQuest,setQuestProfile,normalizeQuest,threshold,levelOf,totalXP,addQuestRead,claimQuest,missionStatus,MISSIONS,mergeQuest,openQuestEgg,drawCard,seasonFor,catalogFor,collectionFor,RARITIES,createQuestReadingClock} from '../src/lib/miaoQuest.ts';
const d=(str='2027-01-03T10:00:00Z')=>new Date(str);
const user=()=>setQuestProfile(blankQuest(),'Miao Uno',0,d());
const mission=id=>MISSIONS.find(m=>m.id===id);
test('50 increasing levels, long-term progression, valid nickname',()=>{
 assert.equal(levelOf(0),1);assert.equal(threshold(2),125);
 for(let l=2;l<=50;l++){assert.ok(threshold(l)>threshold(l-1));assert.equal(levelOf(threshold(l)-1),l-1);assert.equal(levelOf(threshold(l)),l);}
 assert.ok(threshold(50)>45000);assert.equal(levelOf(1e9),50);
 assert.equal(setQuestProfile(blankQuest(),'a@b.com').profile,null);
 assert.equal(setQuestProfile(user(),'Miao Uno',50,d()).profile.avatar,1);
});
test('quest counts actual unique reader sessions, caps time and never grants XP from opens',()=>{
 let s=user();assert.equal(addQuestRead(s,'A','S',29,d()),s);
 for(let i=0;i<3;i++)s=addQuestRead(s,'article'+i,'source'+i,999,d());
 assert.equal(missionStatus(s,mission('d-articles'),d()).progress,3);
 assert.equal(missionStatus(s,mission('d-minutes'),d()).progress,9);
 assert.equal(addQuestRead(s,'article0','source0',999,d()),s);
 assert.equal(totalXP(s),0);
 s=claimQuest(s,'d-articles',d());assert.equal(totalXP(s),20);assert.equal(claimQuest(s,'d-articles',d()),s);
 const tomorrow=d('2027-01-04T10:00:00Z');assert.equal(missionStatus(s,mission('d-articles'),tomorrow).progress,0);assert.equal(totalXP(s),20);
});
test('weekly Monday and calendar month rollover, daily time budget',()=>{
 let s=user();for(let i=0;i<20;i++)s=addQuestRead(s,'a'+i,'src',180,d());
 assert.equal(missionStatus(s,mission('d-minutes'),d()).progress,20);
 assert.equal(missionStatus(s,mission('w-minutes'),d()).progress,20);
 assert.equal(missionStatus(s,mission('w-minutes'),d('2027-01-04T00:00:00Z')).progress,0);
 assert.equal(missionStatus(s,mission('m-minutes'),d('2027-01-04T00:00:00Z')).progress,20);
 assert.equal(missionStatus(s,mission('m-minutes'),d('2027-02-01T00:00:00Z')).progress,0);
});
test('merge accounts without doubling same claims, articles or eggs',()=>{
 let a=user(),b=user();for(let i=0;i<3;i++){a=addQuestRead(a,'a'+i,'src',50,d());b=addQuestRead(b,'a'+i,'src',90,d());}
 a=claimQuest(a,'d-articles',d());b=claimQuest(b,'d-articles',d());
 a=openQuestEgg(a,()=>0,d());b=openQuestEgg(b,()=>.999,d());
 const merged=mergeQuest(a,b,d());assert.equal(totalXP(merged),20);assert.equal(missionStatus(merged,mission('d-articles'),d()).progress,3);assert.equal(Object.keys(merged.eggs).length,1);
 assert.deepEqual(mergeQuest(b,a,d()),merged);assert.deepEqual(mergeQuest(merged,merged,d()),merged);
});
test('one egg per calendar day; no mock next day and no clock rollback',()=>{
 const s=openQuestEgg(user(),()=>0,d());assert.equal(openQuestEgg(s,()=>.999,d()),s);
 assert.equal(openQuestEgg(s,()=>.999,d('2027-01-02T10:00:00Z')),s);
 const next=openQuestEgg(s,()=>0,d('2027-01-04T10:00:00Z'));
 const c=collectionFor(next,'2027-Q1');assert.equal(c.count,1);assert.equal(c.fragments,1);
 assert.equal(Object.keys(next.eggs).length,2);
});
test('all rarities present and weighted draw bounds; seasonal archiving',()=>{
 assert.equal(RARITIES.reduce((a,r)=>a+r.weight,0),100);
 assert.equal(catalogFor('2027-Q1').length,24);assert.equal(new Set(catalogFor('2027-Q1').map(c=>c.rarity)).size,5);
 assert.equal(drawCard('2027-Q1',0,0).rarity,'Comune');assert.equal(drawCard('2027-Q1',.999,.999).rarity,'Leggendaria');
 assert.equal(seasonFor('2026-12-31').id,'2027-Q1');assert.equal(seasonFor('2027-04-01').id,'2027-Q2');
 const a=openQuestEgg(user(),()=>0,d());const b=openQuestEgg(a,()=>.999,d('2027-04-01T00:00:00Z'));
 assert.equal(collectionFor(b,'2027-Q1').count,1);assert.equal(collectionFor(b,'2027-Q2').count,1);
});
test('invalid local payloads, future claim and bogus card are discarded',()=>{
 const s=normalizeQuest({...user(),claims:['d-articles:2027-01-04','fake:2027-01-03'],eggs:{'2027-01-03':'bogus'}},d());
 assert.equal(totalXP(s),0);assert.deepEqual(s.eggs,{});assert.deepEqual(normalizeQuest({schema:9},d()),blankQuest());
});

test('reading clock excludes idle and background time',()=>{
 const clock=createQuestReadingClock(0,true);
 clock.activity(20_000);clock.visibility(90_000,false);clock.visibility(190_000,true);
 clock.activity(220_000);assert.equal(clock.finish(230_000),105);
 const idle=createQuestReadingClock(0,true);assert.equal(idle.finish(3_600_000),45);
});
