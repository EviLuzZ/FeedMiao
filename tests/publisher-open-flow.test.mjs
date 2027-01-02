import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openPublisherFromFeed,publisherDirectUrl} from '../src/lib/publisherOpenFlow.ts';
const article={id:'a',articleKey:'a',feedId:'rss',title:'Titolo',link:'https://publisher.test/article?x=1',sourceName:'Fonte',sourceUrl:'https://publisher.test/feed',excerpt:'testo',paragraphs:['testo'],blocks:[],imageUrl:'',category:'News',author:'',publishedAt:'',faviconUrl:'',readMinutes:2};
test('one tap uses the integrated browser, never unlicensed text extraction or an ordinary browser launch',async()=>{
 const calls=[];assert.equal(await openPublisherFromFeed(article,true,async input=>{calls.push(input);}),true);
 assert.deepEqual(calls,[{url:article.link,inAppOnly:true}]);
 assert.equal(await openPublisherFromFeed(article,true,async()=>{throw Error('missing');}),false);
 assert.equal(openPublisherFromFeed(article,false,async()=>{}),null);
 assert.equal(publisherDirectUrl(article,true,true),null);
 assert.equal(publisherDirectUrl({...article,paragraphs:[],excerpt:'',blocks:[]},true,true),article.link);
 for(const link of ['javascript:evil()','file:///private','https://user:password@publisher.test/article','not-a-url'])assert.equal(publisherDirectUrl({...article,link},true),null);
});
test('native flow preserves publisher page origin, rejects missing Custom Tabs in direct mode and preserves preview actions',()=>{
 const source=readFileSync('android/app/src/main/java/app/sfoglia/rss/FeedMiaoServicesPlugin.java','utf8');
 assert.match(source,/CustomTabsClient\.getPackageName\(getContext\(\),null\)/);
 assert.match(source,/tab\.intent\.setPackage\(provider\)/);
 assert.match(source,/if\(inAppOnly\)\{call\.reject\("Lettura integrata non disponibile"\);return;\}/);
 const app=readFileSync('src/App.tsx','utf8');assert.match(app,/openPublisherFromFeed\(article,rss\)/);assert.match(app,/if\(!opened\)\{handleOpenReaderPreview\(article\);return;\}/);
 assert.match(app,/readingStats\.recordExternalOpen\(article\)/);
 assert.match(readFileSync('src/components/ArticleActionsDialog.tsx','utf8'),/Dettagli e note/);
});
