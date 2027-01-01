import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareStarterSelection} from '../src/lib/starterFeeds.ts';
import {referenceDiscovery,canFetchEditorialFeed} from '../src/lib/editorialRegistry.ts';
import {openEditorialSite} from '../src/lib/openEditorialSite.ts';
test('selected HDblog and Tom’s Hardware are both saved as reference without a fetch',async()=>{
 const result=await prepareStarterSelection(['feed_hdblog','feed_tomshw'],async()=>{throw Error('network should never run');},new AbortController().signal);
 assert.deepEqual(result.references.map(f=>f.id),['feed_hdblog','feed_tomshw']);
 assert.deepEqual(result.verified,[]);assert.deepEqual(result.unavailable,[]);
});
test('manual site URL works without protocol, unknown URL not given RSS permission',()=>{
 const found=referenceDiscovery('example.test');
 assert.equal(found.siteUrl,'https://example.test');assert.equal(found.referenceOnly,true);assert.equal(found.sampleCount,0);
 assert.equal(canFetchEditorialFeed(found.feedUrl),false);
 const known=referenceDiscovery('hdblog.it');assert.equal(known.name,'HDblog');
 for(const url of ['javascript:alert(1)','https://user:pass@example.test','not a domain','https://example.test:1234'])assert.throws(()=>referenceDiscovery(url));
});
test('cancelled selection never commits references',async()=>{
 const c=new AbortController();c.abort();
 await assert.rejects(prepareStarterSelection(['feed_hdblog'],async()=>{throw Error('network');},c.signal),{name:'AbortError'});
});
test('open saved site in Android browser, not in RSS reader',()=>{
 let called=[];globalThis.window={SfogliaNative:{openEditorialBrowser(url){called.push(url);return true;}},open(){throw Error('native should handle');}};
 try{assert.equal(openEditorialSite('https://example.test/'),true);assert.deepEqual(called,['https://example.test/']);assert.equal(openEditorialSite('javascript:alert(1)'),false);}finally{delete globalThis.window;}
});
test('starter uses reference selection and source list no longer reports reference-only feeds as failures',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('src/components/StarterFeedPicker.tsx'),/\[\.\.\.verified,\.\.\.references\]/);
 assert.match(read('src/components/SitesView.tsx'),/referenceOnly&&safeSite\?openEditorialSite/);
 assert.match(read('src/App.tsx'),/refreshableFeeds=useMemo/);
});
