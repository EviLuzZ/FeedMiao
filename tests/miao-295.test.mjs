import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {sanitizeDashboardPrefs,loadDashboardPrefs,saveDashboardPrefs} from '../src/lib/dashboardPrefs.ts';
import {encodeCloudPreferenceEnvelope,decodeCloudToday,decodeCloudPalettes,withLegacyPreferenceFallback} from '../src/lib/cloudPreferenceExtras.ts';
import {applyWeatherAccountPrefs,loadWeatherAccountPrefs,loadWeatherPlace,saveWeatherPlace,setWeatherAccountSync} from '../src/lib/miaoWeather.ts';
import {exportBackupExtras,restoreBackupExtras} from '../src/lib/backupExtras.ts';
import {canonicalFeedEndpoint,withoutFeedFragment} from '../src/lib/feedUrl.ts';
import {readFileSync} from 'node:fs';

const layout=sanitizeDashboardPrefs({visibleSections:{saved:true,highlights:false},sectionOrder:['saved','digest','highlights'],sizes:{saved:'half'},limits:{saved:5},platformOrder:['youtube','rss'],visiblePlatforms:{telegram:false}});
const city={name:'Test',latitude:40.1,longitude:9.2};
function storage(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};}
function useStorage(s){globalThis.localStorage=s;globalThis.window={localStorage:s,dispatchEvent(){return true;}};}

test('old suggested feed URLs repaired without changing feed identity or user settings',()=>{
  const original={id:'legacy',name:'Le Scienze',url:'https://www.lescienze.it/rss/all/rss2.0.xml#x',enabled:false,category:'Scienza'};
  assert.deepEqual(withoutFeedFragment(original),{...original,url:'https://www.lescienze.it/rss'});
  assert.equal(canonicalFeedEndpoint('https://www.ilpost.it/feed/'),'https://www.ilpost.it/feed');
  assert.equal(canonicalFeedEndpoint('https://example.com/feed/'),'https://example.com/feed/');
});
test('Today layout round trips in existing owner-only preference envelope, compatible with old palette clients',()=>{
  const palettes={palettes:[],activeId:null};
  const json=encodeCloudPreferenceEnvelope({personalPalettes:palettes,dashboard:layout,weather:{sync:true,place:city}});
  assert.deepEqual(decodeCloudPalettes(json),palettes);
  assert.deepEqual(decodeCloudToday(json),{dashboard:layout,weather:{sync:true,place:city}});
  assert.deepEqual(decodeCloudToday(JSON.stringify(palettes)),{});
  assert.deepEqual(withLegacyPreferenceFallback({personalPalettes:palettes},{dashboard:layout,weather:{sync:false,place:null}}).dashboard,layout);
  assert.deepEqual(decodeCloudToday(JSON.stringify({...palettes,today:{schema:2,dashboard:layout}})),{});
  const rules=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8');
  assert.match(rules,/isStringBounded\(data.personalPalettesJson, 1, 120000\)/);
});
test('backup round trip restores layout and weather locally, not opt-in; cloud location requires explicit consent',()=>{
  const old=storage(),fresh=storage();useStorage(old);
  try{
    saveDashboardPrefs(layout);saveWeatherPlace(city);
    assert.equal(loadWeatherAccountPrefs(),undefined);
    let json=encodeCloudPreferenceEnvelope({dashboard:layout,weather:loadWeatherAccountPrefs()});
    assert.doesNotMatch(json,/"latitude"|"longitude"|"Test"/);
    const backup=exportBackupExtras();
    setWeatherAccountSync(true);
    assert.deepEqual(loadWeatherAccountPrefs(),{sync:true,place:city});
    json=encodeCloudPreferenceEnvelope({dashboard:layout,weather:loadWeatherAccountPrefs()});
    assert.deepEqual(decodeCloudToday(json).weather,{sync:true,place:city});
    setWeatherAccountSync(false);
    json=encodeCloudPreferenceEnvelope({dashboard:layout,weather:loadWeatherAccountPrefs()});
    assert.doesNotMatch(json,/"latitude"|"longitude"|"Test"/);
    assert.deepEqual(loadWeatherPlace(),city);
    useStorage(fresh);
    restoreBackupExtras(backup);
    assert.deepEqual(loadDashboardPrefs(),layout);
    assert.deepEqual(loadWeatherPlace(),city);
    assert.equal(loadWeatherAccountPrefs(),undefined);
    restoreBackupExtras({amoled:false});assert.deepEqual(loadWeatherPlace(),city);
    applyWeatherAccountPrefs({sync:true,place:{name:'Second',latitude:41.1,longitude:12}});
    assert.equal(loadWeatherPlace().name,'Second');
    applyWeatherAccountPrefs({sync:false,place:null});
    assert.equal(loadWeatherPlace().name,'Second');
    assert.deepEqual(loadWeatherAccountPrefs(),{sync:false,place:null});
    applyWeatherAccountPrefs({sync:true,place:null});
    assert.equal(loadWeatherPlace(),null);
  }finally{delete globalThis.localStorage;delete globalThis.window;}
});
test('actual Firestore serialization restores layout and weather; new fields stay within deployed rule schema',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  try{
    const {createDefaultCloudPreferences,serializePreferences,deserializePreferences}=await server.ssrLoadModule('/src/lib/cloudSync.ts');
    const data=serializePreferences('test-user',{...createDefaultCloudPreferences(),dashboard:layout,weather:{sync:true,place:city}});
    assert.ok(!('dashboard' in data));assert.ok(!('weather' in data));assert.ok(data.personalPalettesJson);
    const decoded=deserializePreferences(data);
    assert.deepEqual(decoded.dashboard,layout);assert.deepEqual(decoded.weather,{sync:true,place:city});
    const old={...data,personalPalettesJson:JSON.stringify({palettes:[],activeId:null})};
    assert.equal(deserializePreferences(old).dashboard,undefined);
    assert.equal(deserializePreferences(old).weather,undefined);
  }finally{await server.close();}
});
test('weather is centered without edit controls in Today; preferences are independent',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  try{
    const {WeatherInfo}=await server.ssrLoadModule('/src/components/MiaoWeather.tsx');
    const render=weather=>renderToStaticMarkup(React.createElement(WeatherInfo,{weather,onOpen(){}}));
    assert.doesNotMatch(render({place:null,snapshot:null}),/<button|Imposta meteo/);
    const active=render({place:city,snapshot:{temperature:7,code:45,day:true,wind:0,at:Date.now()}});
    assert.doesNotMatch(active,/<button|Modifica meteo/);assert.match(active,/Nebbia/);assert.match(active,/justify-center/);assert.match(active,/7°/);
  }finally{await server.close();}
});
