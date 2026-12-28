import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_COLORS,PALETTE_ROLES,makePalette,normalizeHex,sanitizePaletteStore,generatePalette,contrastIssues,isPaletteReadable,mergePersonalPalettes,savePersonalPalettes,loadPersonalPalettes,applyPersonalPalette} from '../src/lib/customPalettes.ts';
import {DEFAULT_FEED_VIEW,loadFeedView,saveFeedView,orderFeedClusters} from '../src/lib/feedViewPrefs.ts';
import {exportBackupExtras,restoreBackupExtras} from '../src/lib/backupExtras.ts';

test('six independent colors, valid defaults and generated hues; locked roles do not change',()=>{
  assert.equal(PALETTE_ROLES.length,6);
  assert.equal(normalizeHex('#abcdef'),'#ABCDEF');
  assert.equal(normalizeHex('url(evil)'),null);
  for(const mode of ['light','dark']){
    assert.deepEqual(contrastIssues(DEFAULT_COLORS[mode],mode),[]);
    for(let h=0;h<360;h+=5)assert.deepEqual(contrastIssues(generatePalette(mode,DEFAULT_COLORS[mode],[],h),mode),[]);
    const locked=generatePalette(mode,DEFAULT_COLORS[mode],['primary','soft'],27);
    assert.equal(locked.primary,DEFAULT_COLORS[mode].primary);
    assert.equal(locked.soft,DEFAULT_COLORS[mode].soft);
  }
  const p=makePalette();
  const invalid={...p,light:{...p.light,text:p.light.background}};
  assert.equal(isPaletteReadable(invalid),false);
  assert.equal(sanitizePaletteStore({palettes:[invalid],activeId:p.id}).activeId,null);
});
test('personal palette conflicts preserve originals and clearing CSS restores built-in theme',()=>{
  const p=makePalette(),p2={...p,name:'Different'};
  const merged=mergePersonalPalettes({palettes:[p2],activeId:p2.id},{palettes:[p],activeId:p.id});
  assert.equal(merged.palettes.length,2);
  assert.notEqual(merged.activeId,p.id);
  const vars=new Map(),root={dataset:{},style:{setProperty:(k,v)=>vars.set(k,v),removeProperty:k=>vars.delete(k)}};
  applyPersonalPalette(root,{...p,ribbon:true},'dark');
  assert.equal(vars.get('--fm-surface'),p.dark.surface);
  assert.equal(root.dataset.personalRibbon,'true');
  applyPersonalPalette(root,undefined,'light');
  assert.equal(vars.size,0);
  assert.equal(root.dataset.personalPalette,undefined);
});
test('backup preserves palettes and feed preferences, older or malformed backups do not reset them',()=>{
  const storage=new Map();
  globalThis.window={localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},dispatchEvent:()=>true};
  try{
    const p=makePalette(),prefs={...DEFAULT_FEED_VIEW,platform:'rss',category:'Manga',order:'source',unreadOnly:true};
    assert.equal(savePersonalPalettes({palettes:[p],activeId:p.id}),true);
    saveFeedView(prefs);
    const backup=exportBackupExtras();
    restoreBackupExtras({feedView:{}});
    assert.deepEqual(loadFeedView(),prefs);
    storage.clear();
    restoreBackupExtras(backup);
    assert.equal(loadPersonalPalettes().activeId,p.id);
    assert.deepEqual(loadFeedView(),prefs);
  }finally{delete globalThis.window;}
});
test('feed sort preserves input order and supports unread and alphabetical source',()=>{
  const a={primary:{articleKey:'a',sourceName:'Zeta'}},b={primary:{articleKey:'b',sourceName:'Alfa'}},c={primary:{articleKey:'c',sourceName:'Beta'}};
  const items=[a,b,c];
  assert.equal(orderFeedClusters(items,'recent',new Set()),items);
  assert.deepEqual(orderFeedClusters(items,'source',new Set()),[b,c,a]);
  assert.deepEqual(orderFeedClusters(items,'unread',new Set(['a'])),[b,c,a]);
  assert.deepEqual(items,[a,b,c]);
});
