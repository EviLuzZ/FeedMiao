import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildUnifiedFeed} from '../src/lib/unifiedFeed.ts';
import {duplicatedReaderImageIndexes} from '../src/lib/readerImages.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const item=(id,feedId,category)=>({articleKey:id,feedId,category,link:'https://example.test/'+id,title:'Titolo '+id,publishedAt:'2026-12-30T12:00:00Z'});
test('single-source filter and swipe removal retain other sources and read archive',()=>{
 const a=item('a','hdblog','Tecnologia'),b=item('b','hdblog','Tecnologia'),c=item('c','other','Tecnologia'),d=item('d','tg_test','Telegram');
 const src={rss:[a,b,c],telegram:[d],youtube:[]};
 const opts={platform:'rss',sourceId:'hdblog',category:'Tutti',unreadOnly:false,groupDuplicates:false,showTelegram:true,showYouTube:true};
 assert.deepEqual(buildUnifiedFeed(src,opts,new Set()).clusters.map(x=>x.primary.articleKey),['a','b']);
 assert.deepEqual(buildUnifiedFeed(src,{...opts,dismissedReadKeys:new Set(['a'])},new Set(['a'])).clusters.map(x=>x.primary.articleKey),['b']);
 assert.equal(buildUnifiedFeed(src,opts,new Set(['a'])).clusters.length,2);
 assert.deepEqual(buildUnifiedFeed(src,{...opts,platform:'telegram',sourceId:'tg_test'},new Set()).clusters.map(x=>x.primary.articleKey),['d']);
});
test('deduplicate resized hero and repeated body image without dropping distinct media',()=>{
 const blocks=[{type:'paragraph'},{type:'image',src:'https://a.test/p.jpg?w=200'},{type:'image',src:'https://a.test/q.jpg'},{type:'image',src:'https://a.test/q.jpg?width=900'},{type:'image',src:'https://a.test/r.jpg'}];
 assert.deepEqual([...duplicatedReaderImageIndexes(blocks,'https://a.test/p.jpg?w=800')],[1,3]);
});
test('weather config moved into options and tutorial; diagnostic comes last',()=>{
 assert.match(read('src/components/TodayView.tsx'),/MiaoWeatherPage/);
 assert.doesNotMatch(read('src/components/TodayView.tsx'),/WeatherSettings/);
 assert.match(read('src/components/SettingsView.tsx'),/title="MiaoMeteo"/);
 assert.match(read('src/components/LaunchExperience.tsx'),/step===3&&<WeatherPreferencesPanel/);
 assert.match(read('src/components/LaunchExperience.tsx'),/step===5&&<ContributionConsent/);
});
