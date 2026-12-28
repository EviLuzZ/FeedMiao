import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {COLOR_PALETTE_OPTIONS} from '../src/types/feed.ts';
import {makePalette,seedPaletteFromSwatches,widgetPalettePreview,PALETTE_ROLES,DEFAULT_RIBBON,normalizeColors,contrastIssues} from '../src/lib/customPalettes.ts';
import {mergeYouTubeVideos} from '../src/lib/youtube.ts';
import {prepareFeedEdit} from '../src/lib/feedEdit.ts';

test('seed any built-in palette: five original swatches plus independent surface and corresponding dark colors',()=>{
  for(const p of COLOR_PALETTE_OPTIONS){
    const c=seedPaletteFromSwatches(p.swatches);
    assert.deepEqual([c.light.background,c.light.text,c.light.primary,c.light.accent,c.light.soft],p.swatches);
    assert.equal(c.light.surface,'#FFFFFF');
    assert.ok(normalizeColors(c.dark));
    assert.deepEqual(contrastIssues(c.dark,'dark'),[]);
  }
});
test('widget preview reflects selected theme, six ribbon stops, opacity and AMOLED',()=>{
  const p={...makePalette(),ribbon:true};
  const light=widgetPalettePreview(p,'light',70),dark=widgetPalettePreview(p,'dark',85);
  assert.equal(light.surface,'rgba(255, 255, 255, 0.7)');
  assert.equal(dark.title,p.dark.text);
  assert.equal(dark.accent,p.dark.primary);
  assert.notEqual(dark.muted,p.dark.text);
  assert.notEqual(dark.read,p.dark.primary);
  assert.notEqual(dark.read,p.dark.text);
  assert.deepEqual(dark.ribbon,PALETTE_ROLES.map(r=>p.dark[r]));
  assert.equal(widgetPalettePreview(p,'amoled',50).surface,'rgba(0, 0, 0, 0.5)');
  assert.deepEqual(widgetPalettePreview({...p,ribbon:false},'dark',100).ribbon,DEFAULT_RIBBON);
  assert.deepEqual(widgetPalettePreview(undefined,'light',100).ribbon,DEFAULT_RIBBON);
  const xml=readFileSync('android/app/src/main/res/layout/widget_feed.xml','utf8');
  const provider=readFileSync('android/app/src/main/java/app/sfoglia/rss/FeedWidgetProvider.java','utf8');
  for(let i=1;i<=6;i++){
    assert.ok(xml.includes('@+id/widget_ribbon_segment_'+i));
    assert.ok(provider.includes('R.id.widget_ribbon_segment_'+i));
  }
  assert.match(provider,/personalRibbon \? FeedWidgetStore.paletteColor/);
});
test('paused YouTube channels retain cached videos across other refreshes; removed channels are pruned',()=>{
  const video=id=>({videoId:id,channelId:id,channelTitle:id,title:id,description:'',thumbnailUrl:'',publishedAt:'2026-12-28T00:00:00Z',url:'https://example.com/'+id});
  const cached=['active','paused','removed'].map(video);
  assert.deepEqual(mergeYouTubeVideos(cached,[],['active'],['active'],['paused']).map(v=>v.channelId),['active','paused']);
  assert.deepEqual(mergeYouTubeVideos(cached,[],[],[],['paused']).map(v=>v.channelId),['paused']);
  assert.equal(cached.length,3);
});
test('renaming a followed YouTube channel preserves ID, enabled state, URL and category',()=>{
  const f={id:'yt_a',name:'Old',enabled:false,category:'YouTube',url:'https://www.youtube.com/feeds/videos.xml?channel_id=a',siteUrl:'https://www.youtube.com/@a',faviconUrl:''};
  const r=prepareFeedEdit([f],f,{name:'New',url:f.url});
  assert.equal(r.ok,true);
  assert.equal(r.urlChanged,false);
  assert.deepEqual(r.feed,{...f,name:'New'});
});
