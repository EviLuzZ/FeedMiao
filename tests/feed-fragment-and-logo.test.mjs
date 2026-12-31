import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {stripFeedUrlFragment,feedEndpointKey,withoutFeedFragment} from '../src/lib/feedUrl.ts';
import {resolveSmartFeedUrl} from '../src/lib/readerTools.ts';
import {prepareFeedEdit,normalizeEditableFeedUrl} from '../src/lib/feedEdit.ts';
import {readFileSync} from 'node:fs';

const endpoint='https://example.com/RSS?category=%23Tecnologia&format=xml';
const legacy={id:'legacy',url:endpoint+'#feed',name:'Test',siteUrl:'https://example.com',category:'Tecnologia',faviconUrl:'',enabled:false,addedAt:'2026-12-01T10:00:00Z'};

test('remove only literal fragment from RSS URL; preserve encoded hashtag, query, case, and identity',()=>{
  for(const input of [endpoint+'#',endpoint+'#tecnologia',endpoint+'#anchor#other',endpoint+' #tag']) {
    assert.equal(stripFeedUrlFragment(input),endpoint);
    assert.equal(feedEndpointKey(input),feedEndpointKey(endpoint));
    assert.equal(normalizeEditableFeedUrl(input),endpoint);
  }
  assert.equal(stripFeedUrlFragment(endpoint),endpoint);
  assert.equal(stripFeedUrlFragment(' #tag'), '');
  assert.deepEqual(withoutFeedFragment(legacy),{...legacy,url:endpoint});
  assert.equal(withoutFeedFragment(legacy).id,legacy.id);
  assert.equal(withoutFeedFragment({...legacy,url:endpoint}).url,endpoint);
  assert.equal(resolveSmartFeedUrl('example.com/feed#tag').normalizedUrl,'https://example.com/feed');
  assert.match(resolveSmartFeedUrl('https://www.reddit.com/r/italy/.rss#comment').normalizedUrl,/\/\.rss$/);
  const edited=prepareFeedEdit([legacy],legacy,{name:legacy.name,url:legacy.url});
  assert.equal(edited.ok,true);assert.equal(edited.changed,true);assert.equal(edited.urlChanged,false);
  assert.deepEqual(edited.feed,{...legacy,url:endpoint});
});

test('native discovery and RSS refresh never send the fragment, even if returned by the bridge',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  const calls=[];
  globalThis.DOMParser=class{parseFromString(){return {documentElement:{localName:'rss',children:[]},querySelector:()=>null,getElementsByTagName:()=>[]};}};
  globalThis.window={SfogliaNative:{fetchUrl(id,url){calls.push(url);queueMicrotask(()=>window.__sfogliaNativeCallback(id,JSON.stringify({ok:true,status:200,text:'<rss/>',contentType:'application/rss+xml',finalUrl:url+'#redirect'})));}}};
  try{
    const {discoverFeed,fetchBatchFeeds}=await server.ssrLoadModule('/src/lib/clientRss.ts');
    const discovered=await discoverFeed(endpoint+'#tecnologia');
    assert.equal(discovered.feedUrl,endpoint);
    assert.deepEqual(calls,[endpoint]);
    const result=await fetchBatchFeeds([legacy],true);
    assert.equal(result.feedStatuses[0].feedId,legacy.id);
    assert.equal(result.feedStatuses[0].ok,true);
    assert.deepEqual(calls,[endpoint,endpoint]);
    await assert.rejects(discoverFeed('#'),/indirizzo web valido/);
  }finally{delete globalThis.DOMParser;delete globalThis.window;await server.close();}
});

test('Seguiti renders the same exact logo dimensions as Feed; compact layout remains',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  try {
    const {SourcesHubView}=await server.ssrLoadModule('/src/components/SourcesHubView.tsx');
    const {MainSectionHeader}=await server.ssrLoadModule('/src/components/MainSectionHeader.tsx');
    const hub=renderToStaticMarkup(React.createElement(SourcesHubView,{activeTab:'rss',feeds:[],telegramCount:0,youtubeCount:0,amazonCount:0,unreadDropsCount:0,onChangeTab(){},renderRss:()=>null,renderTelegram:()=>null,renderYouTube:()=>null,renderAmazon:()=>null}));
    const feed=renderToStaticMarkup(React.createElement(MainSectionHeader,{title:'Feed'}));
    for(const html of [hub,feed]){
      const logo=html.match(/<img[^>]*width="44"[^>]*height="44"[^>]*>/)?.[0];
      assert.ok(logo,'44px logo');assert.match(html,/fm-miaoicon w-11 h-11/);assert.match(logo,/\/miaoicons\//);
    }
    assert.ok(hub.includes('data-followed-header-actions'));
  }finally{await server.close();}
});

test('all feed insertion and persistence paths normalize endpoints, not article links',()=>{
  const src=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  assert.match(src('src/components/AddSiteModal.tsx'),/feedUrl: stripFeedUrlFragment\(parsed.toString\(\)\)/);
  assert.match(src('src/components/AddSiteModal.tsx'),/url: stripFeedUrlFragment\(discovered.feedUrl\)/);
  assert.match(src('src/hooks/useFeedLibrary.ts'),/const endpoint = canonicalFeedEndpoint\(input.url\)/);
  assert.match(src('src/hooks/useFeedLibrary.ts'),/feedEndpointKey\(f.url\) === feedEndpointKey\(nextItem.url\)/);
  assert.match(src('src/lib/cloudSync.ts'),/canonicalFeedEndpoint\(clampSafeUrl\(feed.url/);
  assert.match(src('src/lib/cloudSync.ts'),/canonicalFeedEndpoint\(clampSafeUrl\(raw.url/);
});
