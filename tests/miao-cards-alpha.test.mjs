import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {MIAO_CARDS,openDailyEgg,readCards,drawCard,seasonKey,canOpenEgg,normalizeCards} from '../src/lib/miaoCards.ts';
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
test('original assets, three rarity bands and one successful egg per UTC day',()=>{
 assert.equal(MIAO_CARDS.length,18);
 for(const c of MIAO_CARDS)assert.ok(existsSync('public/miaoavatars/'+c.id+'.webp'));
 assert.equal(drawCard(()=>0).rarity,'common');assert.equal(drawCard(()=>0.9).rarity,'rare');assert.equal(drawCard(()=>0.99).rarity,'legendary');
 const db=storage(),date=new Date('2027-03-31T23:59:00Z');
 const result=openDailyEgg(db,date,()=>0);assert.equal(result.card.id,'classic');
 assert.equal(openDailyEgg(db,date,()=>0.99).card,null);
 assert.equal(canOpenEgg(readCards(db),new Date('2027-03-30T00:00:00Z')),false);
 const next=new Date('2027-04-01T00:00:00Z');assert.equal(seasonKey(next),'2027-Q2');
 assert.equal(openDailyEgg(db,next,()=>0).card.id,'classic');
 assert.deepEqual(readCards(db).albums,{'2027-Q1':{classic:1},'2027-Q2':{classic:1}});
});
test('failed storage never grants a card and invalid data is bounded',()=>{
 const db=storage();assert.throws(()=>openDailyEgg({...db,setItem:()=>{throw Error('quota')}},new Date('2027-01-01'),()=>0));assert.equal(readCards(db).lastClaim,'');
 assert.deepEqual(normalizeCards({albums:{bad:{classic:1},'2027-Q1':{classic:-1,star:2,fake:4}}}).albums,{'2027-Q1':{star:2}});
});
test('the real Vite Alpha runtime disables production updates, even without an explicit env flag',async()=>{
 const {createServer}=await import('vite');
 const {mkdtemp,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');const {join}=await import('node:path');
 const cacheDir=await mkdtemp(join(tmpdir(),'feedmiao-alpha-test-'));
 const server=await createServer({cacheDir,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,ws:false},appType:'custom'});
 try{
  const {IS_ALPHA_PREVIEW}=await server.ssrLoadModule('/src/lib/appInfo.ts');
  assert.equal(IS_ALPHA_PREVIEW,true);
  const {downloadAndInstallNativeApk,installCachedNativeApk}=await server.ssrLoadModule('/src/lib/appUpdater.ts');
  assert.equal((await downloadAndInstallNativeApk('https://example.com/a.apk','a.apk')).ok,false);
  assert.equal(installCachedNativeApk('a.apk').ok,false);
 }finally{await server.close();await rm(cacheDir,{recursive:true,force:true});}
});
