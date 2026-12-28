import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEditableFeedUrl, prepareFeedEdit, applyFeedEdit, verifyFeedEdit } from '../src/lib/feedEdit.ts';
import { readFileSync } from 'node:fs';
const original={id:'legacy-id',name:'Tom',url:'https://example.com/feed/',siteUrl:'https://example.com',category:'Tecnologia',faviconUrl:'https://example.com/icon.png',enabled:false,addedAt:'2026-01-01T00:00:00Z'};
const other={...original,id:'other',name:'Other',url:'https://example.org/rss'};
const newUrl='https://example.com/rss?format=atom';
const signal=()=>new AbortController().signal;
test('editing changes only name and URL, preserving id, metadata, ordering and other sources',()=>{
  const latest={...original,category:'Notizie',enabled:true};
  const r=applyFeedEdit([other,latest],original,{name:'  Tom nuovo  ',url:newUrl});
  assert.equal(r.ok,true);
  assert.equal(r.urlChanged,true);
  assert.deepEqual(r.feeds,[other,{...latest,name:'Tom nuovo',url:newUrl}]);
  assert.equal(r.feeds[0],other);
});
test('rename and equivalent normalized URL do not request the network or rewrite storage URL',async()=>{
  const originalNoSlash={...original,url:'https://example.com'};
  const p=prepareFeedEdit([originalNoSlash],originalNoSlash,{name:'Nuovo',url:'example.com/'});
  assert.equal(p.ok,true);assert.equal(p.urlChanged,false);
  assert.equal(p.feed.url,originalNoSlash.url);
  assert.deepEqual(await verifyFeedEdit(p,()=>assert.fail('network used for rename'),signal()),{ok:true,changed:true,urlChanged:false});
  assert.equal(applyFeedEdit([original],original,{name:original.name,url:original.url}).changed,false);
});
test('duplicate endpoint, unsafe schemes, invalid ports and blank names are rejected',()=>{
  assert.equal(prepareFeedEdit([original,other],original,{name:'Tom',url:'HTTPS://EXAMPLE.ORG/rss#section'}).ok,false);
  for(const url of ['javascript:alert(1)','https:example.org','https://user:pass@example.org','https://example.org:2222','https://exam ple.org','https://example.org\\path','file:///tmp/a']){
    assert.throws(()=>normalizeEditableFeedUrl(url),Error,url);
  }
  assert.equal(prepareFeedEdit([original],original,{name:' ',url:newUrl}).ok,false);
  assert.equal(prepareFeedEdit([original],original,{name:'Tom',url:'https://www.youtube.com/feeds/videos.xml?channel_id=x'}).ok,false);
  assert.equal(normalizeEditableFeedUrl('example.com/feed/#fragment'),'https://example.com/feed/');
});
test('stale or removed sources cannot be replaced and duplicate introduced during validation cannot commit',()=>{
  assert.equal(applyFeedEdit([{...original,name:'Edited elsewhere'}],original,{name:'Local',url:newUrl}).ok,false);
  assert.equal(applyFeedEdit([],original,{name:'Local',url:newUrl}).ok,false);
  const feeds=[original,{...other,url:newUrl}];
  const r=applyFeedEdit(feeds,original,{name:'Tom',url:newUrl});
  assert.equal(r.ok,false);assert.equal(r.feeds,feeds);
});
test('new URL requires a successful feed result, including a valid empty feed',async()=>{
  const feeds=[original];
  const p=prepareFeedEdit(feeds,original,{name:'Tom',url:newUrl});
  const failed=await verifyFeedEdit(p,async(feed)=>({feedStatuses:[{feedId:feed.id,ok:false,count:0,error:'HTTP 403'}]}),signal());
  assert.deepEqual(failed,{ok:false,error:'HTTP 403'});
  assert.equal(feeds[0],original);assert.equal(original.url,'https://example.com/feed/');
  assert.equal((await verifyFeedEdit(p,async()=>({feedStatuses:[]}),signal())).ok,false);
  assert.equal((await verifyFeedEdit(p,async(feed)=>{assert.equal(feed.url,newUrl);return {feedStatuses:[{feedId:feed.id,ok:true,count:0}]};},signal())).ok,true);
});
test('cancellation during verification prevents a successful result',async()=>{
  const controller=new AbortController();
  const p=prepareFeedEdit([original],original,{name:'Tom',url:newUrl});
  await assert.rejects(verifyFeedEdit(p,async(feed)=>{controller.abort();return {feedStatuses:[{feedId:feed.id,ok:true,count:1}]};},controller.signal),{name:'AbortError'});
});
test('inline editor uses a verified result before saving and is wired to identity-preserving edit',()=>{
  const src=(path)=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
  assert.match(src('src/components/SitesView.tsx'),/<EditFeedForm key=\{feed.id\}/);
  const form=src('src/components/EditFeedForm.tsx');
  assert.ok(form.indexOf('await verifyFeedEdit')<form.indexOf('const saved=onSave'));
  assert.match(form,/if\(!verified.ok\)\{.*return;/);
  assert.match(src('src/App.tsx'),/onEditFeed=\{handleEditFeed\}/);
  assert.match(src('src/hooks/useFeedLibrary.ts'),/applyFeedEdit\(feedsRef.current,original,edit\)/);
});
