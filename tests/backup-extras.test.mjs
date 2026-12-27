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
