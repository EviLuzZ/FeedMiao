import test from 'node:test';
import assert from 'node:assert/strict';
import {exportBackupExtras, restoreBackupExtras} from '../src/lib/backupExtras.ts';
import {saveDigestSettings, loadDigestSettings, saveReadArticleKeys} from '../src/lib/readerTools.ts';
import {saveArticleAnnotations} from '../src/lib/articleAnnotations.ts';

function withStorage(run) {
  const storage=new Map();
  globalThis.window={localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},dispatchEvent:()=>true};
  try {run(storage);} finally {delete globalThis.window;}
}
test('backup v3 round trips new preferences, filters, read state, collections and annotations',()=>{
  withStorage(()=>{
    const input={amoled:true,feedDensity:'compact',performance:{profile:'saver',imageLoadingMode:'on-demand'},
      widget:{theme:'dark',opacity:65,textSize:'lg'},mutedKeywords:['Spoiler','spoiler'],groupDuplicates:false,
      digest:{enabled:true,hour:9,minute:15,maxItems:8},readArticleKeys:['read-a'],
      collections:['Manga'],annotations:{a:{note:'Nota',highlights:['Citazione'],collection:'Manga',updatedAt:'2026-12-27T00:00:00Z'}}};
    assert.equal(restoreBackupExtras(input),true);
    const saved=exportBackupExtras();
    assert.equal(saved.amoled,true);
    assert.equal(saved.feedDensity,'compact');
    assert.deepEqual(saved.performance,input.performance);
    assert.equal(saved.widget.theme,'dark');
    assert.equal(saved.widget.opacity,65);
    assert.deepEqual(saved.mutedKeywords,['Spoiler']);
    assert.equal(saved.groupDuplicates,false);
    assert.deepEqual(saved.digest,input.digest);
    assert.deepEqual(saved.readArticleKeys,['read-a']);
    assert.ok(saved.collections.includes('Manga'));
    assert.equal(saved.annotations.a.note,'Nota');
  });
});
test('old backups do not reset settings; importing merges local reads and preserves newer notes and digest delivery date',()=>{
  withStorage(()=>{
    saveDigestSettings({enabled:true,hour:8,minute:30,maxItems:5,lastSentDate:'2026-12-27'});
    saveReadArticleKeys(['local-read']);
    saveArticleAnnotations({a:{note:'Nuova',highlights:[],collection:'',updatedAt:'2026-12-27T12:00:00Z'}});
    assert.equal(restoreBackupExtras(undefined),false);
    restoreBackupExtras({digest:{enabled:true,hour:9,minute:0,maxItems:8,lastSentDate:'1999-01-01'},readArticleKeys:['imported-read'],
       annotations:{a:{note:'Vecchia',updatedAt:'2026-12-25T00:00:00Z'}}});
    const result=exportBackupExtras();
    assert.equal(loadDigestSettings().lastSentDate,'2026-12-27');
    assert.deepEqual(result.readArticleKeys,['imported-read','local-read']);
    assert.equal(result.annotations.a.note,'Nuova');
    assert.equal('lastSentDate' in result.digest,false);
  });
});

test('custom Today modules and gestures survive backup and restore, including hidden articles',()=>{
  let backup;
  withStorage(()=>{
    restoreBackupExtras({dashboard:{sectionOrder:['saved','highlights','unread'],visibleSections:{saved:true,unread:false},
      platformOrder:['youtube','rss'],visiblePlatforms:{telegram:false},sizes:{saved:'half'},limits:{saved:5}},
      gestures:{enabled:true,inverted:true,haptic:true},hiddenArticleKeys:['hidden-a']});
    backup=exportBackupExtras();
  });
  withStorage(()=>{
    restoreBackupExtras(backup);
    const restored=exportBackupExtras();
    assert.deepEqual(restored.dashboard,backup.dashboard);
    assert.deepEqual(restored.dashboard.sectionOrder.slice(0,3),['saved','highlights','unread']);
    assert.equal(restored.dashboard.sizes.saved,'half');
    assert.equal(restored.dashboard.limits.saved,5);
    assert.deepEqual(restored.gestures,{enabled:true,inverted:true,haptic:true});
    assert.deepEqual(restored.hiddenArticleKeys,['hidden-a']);
  });
});

test('older or partially malformed backups preserve local settings and sanitize new fields',()=>{
  withStorage(()=>{
    restoreBackupExtras({dashboard:{sectionOrder:['topics','bogus','topics'],visibleSections:{topics:true},sizes:{highlights:'half'},limits:{topics:999}},
      gestures:{enabled:false,inverted:true,haptic:true},hiddenArticleKeys:['local-hidden']});
    const before=exportBackupExtras();
    assert.equal(before.dashboard.sectionOrder[0],'topics');
    assert.equal(before.dashboard.sectionOrder.includes('bogus'),false);
    assert.equal(before.dashboard.sizes.highlights,'full');
    assert.equal(before.dashboard.limits.topics,3);
    restoreBackupExtras({amoled:true,gestures:{enabled:'bad',haptic:false},hiddenArticleKeys:['imported-hidden',null,'local-hidden']});
    const restored=exportBackupExtras();
    assert.deepEqual(restored.dashboard,before.dashboard);
    assert.deepEqual(restored.gestures,{enabled:false,inverted:true,haptic:false});
    assert.deepEqual(new Set(restored.hiddenArticleKeys),new Set(['imported-hidden','local-hidden']));
  });
});
