import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { feedEndpointKey } from '../src/lib/feedUrl.ts';
import { prepareFeedEdit } from '../src/lib/feedEdit.ts';

const source = {id:'one',name:'One',url:'https://example.com/old',siteUrl:'https://example.com',category:'News',faviconUrl:'',enabled:true};
test('feed identity normalizes domain and fragments without conflating paths or query values',()=>{
  assert.equal(feedEndpointKey('HTTPS://EXAMPLE.COM:443/RSS?a=Token#section'),feedEndpointKey('https://example.com/RSS?a=Token'));
  assert.notEqual(feedEndpointKey('https://example.com/RSS'),feedEndpointKey('https://example.com/rss'));
  assert.notEqual(feedEndpointKey('https://example.com/rss?a=Token'),feedEndpointKey('https://example.com/rss?a=token'));
  assert.notEqual(feedEndpointKey('https://example.com/feed?a=1'),feedEndpointKey('https://example.com/feed?A=1'));
  assert.notEqual(feedEndpointKey('https://www.youtube.com/feeds/videos.xml?channel_id=UCAbC'),feedEndpointKey('https://www.youtube.com/feeds/videos.xml?channel_id=UCabc'));
  assert.notEqual(feedEndpointKey('https://example.com/feed'),feedEndpointKey('https://example.com/feed/'));
  assert.equal(feedEndpointKey('https://example.com/feed?tag=%23ABC#fragment'),'https://example.com/feed?tag=%23ABC');
});
test('feed editing accepts distinct case-sensitive endpoints but rejects a real duplicate',()=>{
  const other={...source,id:'two',name:'Two',url:'https://example.com/RSS?category=News'};
  assert.equal(prepareFeedEdit([source,other],source,{name:source.name,url:'https://example.com/RSS?category=news'}).ok,true);
  assert.equal(prepareFeedEdit([source,other],source,{name:source.name,url:'https://example.com/rss?category=News'}).ok,true);
  assert.equal(prepareFeedEdit([source,other],source,{name:source.name,url:'HTTPS://EXAMPLE.COM/RSS?category=News#anchor'}).ok,false);
});
test('cloud merge, source suggestions and YouTube use the same endpoint identity',()=>{
  const src=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
  assert.match(src('src/hooks/useCloudSync.ts'),/\(f\) => feedEndpointKey\(f.url\)/);
  assert.match(src('src/hooks/useFeedLibrary.ts'),/feedEndpointKey\(f.url\) === feedEndpointKey\(nextItem.url\)/);
  assert.match(src('src/components/YouTubeView.tsx'),/followedFeedUrlSet.has\(feedEndpointKey\(ch.feedUrl\)\)/);
  assert.match(src('src/components/SitesView.tsx'),/existingUrlSet.has\(feedEndpointKey\(pub.url\)\)/);
  assert.match(src('src/lib/recommendations.ts'),/existingUrls.has\(feedEndpointKey\(pub.url\)\)/);
});
