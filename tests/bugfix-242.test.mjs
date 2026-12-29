import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DEFAULT_COLORS,makePalette} from '../src/lib/customPalettes.ts';
import {decodeCloudPalettes,encodeCloudPalettes,decodeCloudFeedView,withLegacyPreferenceFallback,mergeFirstCloudPalettes} from '../src/lib/cloudPreferenceExtras.ts';
import {loadFeedView,saveFeedView,DEFAULT_FEED_VIEW} from '../src/lib/feedViewPrefs.ts';
import {readNotificationSettings,writeNotificationSettings,sanitizeNotificationSettingsInput} from '../src/lib/notifications.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('cloud palette round trip validates colors, selection, duplicates and oversized data',()=>{
 const p={...makePalette('Test',DEFAULT_COLORS.light,DEFAULT_COLORS.dark),id:'p-test'};
 const store={palettes:[p],activeId:p.id};
 assert.deepEqual(decodeCloudPalettes(encodeCloudPalettes(store)),store);
 assert.deepEqual(decodeCloudPalettes('{"palettes":[],"activeId":null}'),{palettes:[],activeId:null});
 assert.equal(decodeCloudPalettes('{"palettes":[{}],"activeId":null}'),undefined);
 assert.equal(decodeCloudPalettes(JSON.stringify({...store,palettes:[p,p]})),undefined);
 assert.equal(decodeCloudPalettes(JSON.stringify({...store,activeId:'p-absent'})),undefined);
 assert.equal(decodeCloudPalettes('x'.repeat(120001)),undefined);
 const many={palettes:Array.from({length:1000},(_,i)=>({...p,id:'p-'+i})),activeId:null};
 assert.equal(encodeCloudPalettes(many),undefined);
});
test('legacy cloud preferences do not overwrite local extras; explicit empty values propagate',()=>{
 const local={personalPalettes:{palettes:[makePalette()],activeId:null},feedView:{...DEFAULT_FEED_VIEW,category:'Tecnologia'}};
 assert.deepEqual(withLegacyPreferenceFallback({},local),local);
 const remote={personalPalettes:{palettes:[],activeId:null},feedView:{...DEFAULT_FEED_VIEW,unreadOnly:false}};
 assert.deepEqual(withLegacyPreferenceFallback(remote,local),remote);
 assert.equal(decodeCloudFeedView({...DEFAULT_FEED_VIEW,unreadOnly:'false'}),undefined);
 assert.equal(decodeCloudFeedView({...DEFAULT_FEED_VIEW,category:'x'.repeat(101)}),undefined);
 assert.deepEqual(decodeCloudFeedView(remote.feedView),remote.feedView);
});
test('battery saver defaults to true, explicit opt-out persists through local storage and backup sanitization',()=>{
 const values=new Map();
 globalThis.window={localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}};
 try{
  assert.equal(readNotificationSettings().respectBatterySaver,true);
  writeNotificationSettings({...readNotificationSettings(),respectBatterySaver:false});
  assert.equal(readNotificationSettings().respectBatterySaver,false);
  assert.equal(sanitizeNotificationSettingsInput({respectBatterySaver:false}).respectBatterySaver,false);
  assert.equal(sanitizeNotificationSettingsInput({respectBatterySaver:'false'}).respectBatterySaver,true);
  assert.equal(loadFeedView().unreadOnly,true);
  saveFeedView({...DEFAULT_FEED_VIEW,unreadOnly:false});
  assert.equal(loadFeedView().unreadOnly,false);
 }finally{delete globalThis.window;}
});
test('dark palette muted text and safe result links use the intended paths',()=>{
 assert.match(read('src/index.css'),/:root\.dark\[data-personal-palette="true"\]\[data-palette\]\[data-design\]\s*\{[^}]*--pal-lilac:var\(--fm-muted\)/);
 const search=read('src/components/GlobalSearchDialog.tsx');
 assert.doesNotMatch(search,/window\.open\(/);
 assert.match(search,/<a key=\{result\.key\} href=\{link\} target="_blank" rel="noopener noreferrer"/);
 assert.match(search,/if \(!isSafeHttpUrl\(link\)\)/);
 assert.match(read('src/App.tsx'),/respectBatterySaver: notificationSettings\.respectBatterySaver !== false/);
});
test('cloud rules keep extras optional and validate feed view while restricting ownership',()=>{
 const rules=read('firestore.rules');
 assert.match(rules,/!\('personalPalettesJson' in data\) \|\| isStringBounded\(data\.personalPalettesJson, 1, 120000\)/);
 assert.match(rules,/data\.feedView\.keys\(\)\.hasOnly\(\['platform', 'category', 'unreadOnly', 'order'\]\)/);
 assert.match(rules,/data\.feedView\.unreadOnly is bool/);
 assert.match(rules,/data\.ownerId == request\.auth\.uid/);
 const sync=read('src/lib/cloudSync.ts');
 assert.match(sync,/await write\(false\);\s*return false/);
 assert.match(read('src/hooks/useCloudSync.ts'),/prefsSerialized !== rejectedExtrasSigRef\.current/);
});

test('first cloud migration preserves independent and conflicting local palettes without duplicating on retry',()=>{
 const first={...makePalette('Remote'),id:'p-test'};
 const local={palettes:[{...first,name:'Local'}, {...makePalette('Other'),id:'p-other'}],activeId:'p-test'};
 const remote={palettes:[first],activeId:'p-test'};
 const merged=mergeFirstCloudPalettes(remote,local);
 assert.equal(merged.palettes.length,3);
 assert.equal(merged.palettes[0].name,'Remote');
 assert.equal(merged.activeId,'p-test');
 assert.deepEqual(mergeFirstCloudPalettes(merged,local),merged);
});
