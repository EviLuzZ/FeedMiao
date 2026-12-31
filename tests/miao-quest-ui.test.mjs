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
test('Premium Quest uses shared UI and preserves the five-tab floating navigation',async()=>{
 process.env.VITE_FEEDMIAO_PREMIUM_BETA='true';
 const server=await createServer({server:{middlewareMode:true,ws:false},appType:'custom'});
 try{
  const {BottomNavV2}=await server.ssrLoadModule('/src/components/BottomNavV2.tsx');
  const {MiaoQuestView}=await server.ssrLoadModule('/src/components/MiaoQuestView.tsx');
  const nav=renderToStaticMarkup(React.createElement(BottomNavV2,navProps));
  assert.match(nav,/fm-floating-nav/);
  assert.match(nav,/>Oggi<[\s\S]*?>Feed<[\s\S]*?>Seguiti<[\s\S]*?>Avvisi<[\s\S]*?>Quest</);
  assert.doesNotMatch(nav,/>Salvati</);
  const html=renderToStaticMarkup(React.createElement(MiaoQuestView,{quest:{state:profile,ready:true,sync:'guest',storageError:false,guestAvailable:false,importGuest:nop,retry:nop,profile:nop,read:nop,claim:nop,egg:nop},onAccount:nop}));
  for(const label of ['MiaoQuest','Sfide','Avatar','Uovo','Album','Miao Uno','Livello 1','Giornaliere','Settimanali','Mensili'])assert.match(html,new RegExp(label));
  assert.match(html,/fm-main-header/);assert.match(html,/fm-source-tabs/);
  assert.doesNotMatch(html,/<iframe|Simula il giorno|Classifica demo/);
 }finally{await server.close();delete process.env.VITE_FEEDMIAO_PREMIUM_BETA;}
});
test('isolated premium release and private quest cloud rules, not a public score write',()=>{
 const rules=readFileSync('firestore.rules','utf8');
 const block=rules.slice(rules.indexOf('match /sync/quest'),rules.indexOf('match /sync/{docId}'));
 assert.match(block,/isOwner\(userId\)/);assert.match(block,/incoming\(\).ownerId == userId/);
 assert.match(block,/isVerifiedUser/);assert.match(block,/240000/);
 assert.doesNotMatch(rules,/match \/questLeaderboard/);
 const gradle=readFileSync('android/app/build.gradle','utf8');
 assert.match(gradle,/applicationIdSuffix "\.premium"/);assert.match(gradle,/versionCode 125/);
 const workflow=readFileSync('.github/workflows/premium-beta.yml','utf8');
 assert.match(workflow,/branches: \[premium-beta\]/);assert.match(workflow,/--prerelease --latest=false/);
});
