import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {readFileSync} from 'node:fs';
import {blankQuest,setQuestProfile} from '../src/lib/miaoQuest.ts';
const nop=()=>{};
const navProps={activeView:'quest',unreadAlertsCount:0,unreadDropsCount:0,onSelect:nop};
const profile=setQuestProfile(blankQuest(),'Miao Uno');
test('Stable Quest uses shared UI and preserves the five-tab floating navigation',async()=>{
 const server=await createServer({server:{middlewareMode:true,ws:false},appType:'custom'});
 try{
  const {BottomNavV2}=await server.ssrLoadModule('/src/components/BottomNavV2.tsx');
  const {MiaoQuestView}=await server.ssrLoadModule('/src/components/MiaoQuestView.tsx');
  const nav=renderToStaticMarkup(React.createElement(BottomNavV2,navProps));
  assert.match(nav,/fm-floating-nav/);
  assert.match(nav,/>Oggi<[\s\S]*?>Feed<[\s\S]*?>Seguiti<[\s\S]*?>Avvisi<[\s\S]*?>Quest</);
  assert.doesNotMatch(nav,/>Salvati</);
  const html=renderToStaticMarkup(React.createElement(MiaoQuestView,{quest:{scope:'guest',state:profile,ready:true,sync:'guest',storageError:false,guestAvailable:false,importGuest:nop,retry:nop,profile:nop,read:nop,claim:nop,cloudEnabled:false},onAccount:nop}));
  for(const label of ['MiaoQuest','Sfide','Avatar','Carte','Miao Uno','Livello 1','Giornaliere','Settimanali','Mensili'])assert.match(html,new RegExp(label));
  assert.doesNotMatch(html,/>Uovo<|>Album</);
  const flags=await server.ssrLoadModule('/src/lib/questFlags.ts');
  assert.equal(flags.QUEST_ENABLED,true);
  assert.match(html,/fm-main-header/);assert.match(html,/fm-source-tabs/);
  assert.doesNotMatch(html,/<iframe|Simula il giorno|Classifica demo/);
 }finally{await server.close();}
});
test('stable package and private quest cloud rules, not a public score write',()=>{
 const rules=readFileSync('firestore.rules','utf8');
 const block=rules.slice(rules.indexOf('match /sync/quest'),rules.indexOf('match /sync/{docId}'));
 assert.match(block,/isOwner\(userId\)/);assert.match(block,/incoming\(\).ownerId == userId/);
 assert.match(block,/isVerifiedUser/);assert.match(block,/240000/);
 assert.doesNotMatch(rules,/match \/questLeaderboard/);
 const gradle=readFileSync('android/app/build.gradle','utf8');
 assert.match(gradle,/applicationId "app\.sfoglia\.rss"/);assert.doesNotMatch(gradle,/applicationIdSuffix "\.(?:premium|beta)"/);
});

test('warrior gallery shows 100 armor choices, locked levels and correct counter',async()=>{
 const server=await createServer({server:{middlewareMode:true,ws:false},appType:'custom'});
 try{
  const {WarriorGallery}=await server.ssrLoadModule('/src/components/MiaoQuestView.tsx');
  const html=renderToStaticMarkup(React.createElement(WarriorGallery,{level:1,avatar:1,onSelect:nop}));
  assert.match(html,/>1\/100</);
  assert.equal((html.match(/<button /g)||[]).length,100);
  assert.equal((html.match(/disabled=""/g)||[]).length,99);
  assert.match(html,/aria-label="Livello 100 bloccato"/);
  assert.doesNotMatch(html,/altre ricompense/);
  const veteran=renderToStaticMarkup(React.createElement(WarriorGallery,{level:100,avatar:100,onSelect:nop}));
  assert.match(veteran,/>100\/100</);
  assert.match(veteran,/aria-pressed="true" aria-label="Livello 100"/);
  assert.doesNotMatch(veteran,/disabled=""/);
  for(let n=51;n<=100;n++){
   assert.match(veteran,new RegExp('/warriors/level-'+n+'\\.webp'));
   const file=readFileSync('public/warriors/level-'+n+'.webp');
   assert.equal(file.subarray(8,12).toString(),'WEBP');
  }
 }finally{await server.close();}
});
