import test from 'node:test';
import assert from 'node:assert/strict';
import {
  todayAdLayout, DEFAULT_DASHBOARD_ORDER, DEFAULT_DASHBOARD_PREFS, sanitizeDashboardPrefs, loadDashboardPrefs, saveDashboardPrefs,
  moveDashboardSectionTo, moveVisibleDashboardSection, setDashboardModuleVisibility, dashboardPreset, selectDashboardArticles, summarizeTodayNews,
} from '../src/lib/dashboardPrefs.ts';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

const art=(n,platform='rss',title='News '+n)=>({articleKey:platform+':'+n,feedId:platform,title,sourceName:platform,excerpt:'',link:'https://example.com/'+platform+'/'+n,publishedAt:new Date(2026,11,27,10,0,n).toISOString(),imageUrl:'https://example.com/photo.jpg'});

test('v3 order and choices are migrated, optional modules hidden; v4 sizes and limits persist',()=>{
  const values=new Map();
  globalThis.window={localStorage:{getItem:key=>values.get(key)??null,setItem:(key,v)=>values.set(key,v)}};
  try{
    values.set('feedmiao_v3_dashboard_prefs',JSON.stringify({sectionOrder:['highlights','digest','sources','unread','shortcuts','continueReading'],visibleSections:{digest:false,shortcuts:true},visiblePlatforms:{amazon:false},platformOrder:['youtube','rss','telegram','amazon']}));
    const migrated=loadDashboardPrefs();
    assert.deepEqual(migrated.sectionOrder.slice(0,6),['highlights','digest','sources','unread','shortcuts','continueReading']);
    assert.equal(migrated.visibleSections.digest,false);
    assert.equal(migrated.visibleSections.shortcuts,true);
    assert.equal(migrated.visibleSections.weather,false);
    assert.equal(migrated.visiblePlatforms.amazon,undefined);
    assert.equal(migrated.platformOrder[0],'youtube');
    const custom={...migrated,sizes:{...migrated.sizes,unread:'half',highlights:'compact'},limits:{...migrated.limits,shortcuts:9}};
    saveDashboardPrefs(custom);
    assert.deepEqual(loadDashboardPrefs(),custom);
    assert.ok(values.has('feedmiao_v4_dashboard_prefs'));
  }finally{delete globalThis.window;}
});
test('unknown module IDs, duplicate order, illegal sizes and counts are sanitized',()=>{
  const p=sanitizeDashboardPrefs({sectionOrder:['saved','bogus','saved','digest'],sizes:{highlights:'half',sources:'garbage',saved:'half'},limits:{youtube:99,saved:1,shortcuts:6},visibleSections:{saved:'true',amazon:true}});
  assert.equal(p.sectionOrder.length,DEFAULT_DASHBOARD_ORDER.length);
  assert.deepEqual(p.sectionOrder.slice(0,2),['saved','digest']);
  assert.equal(p.sizes.highlights,'full');
  assert.equal(p.sizes.sources,'full');
  assert.equal(p.sizes.saved,'half');
  assert.equal(p.limits.youtube,3);
  assert.equal(p.limits.saved,1);
  assert.equal(p.visibleSections.saved,false);
  assert.equal(p.visibleSections.amazon,undefined);
});
test('drag insertion, accessible arrows, hiding, adding and reset preserve all module IDs',()=>{
  let p=sanitizeDashboardPrefs(null);
  p=moveDashboardSectionTo(p,'highlights','unread');
  assert.equal(p.sectionOrder[0],'highlights');
  p=moveVisibleDashboardSection(p,'highlights',1);
  assert.equal(p.sectionOrder[1],'highlights');
  p=setDashboardModuleVisibility(p,'unread',false);
  p=setDashboardModuleVisibility(p,'weather',true);
  assert.equal(p.sectionOrder.at(-1),'weather');
  p=moveVisibleDashboardSection(p,'weather',-1);
  assert.deepEqual(p.sectionOrder.filter(id=>p.visibleSections[id]),['highlights','sources','weather','digest']);
  assert.equal(new Set(p.sectionOrder).size,DEFAULT_DASHBOARD_ORDER.length);
  assert.deepEqual(dashboardPreset('essential'),DEFAULT_DASHBOARD_PREFS);
  for(const name of ['reader','multimedia']){
    const preset=dashboardPreset(name);
    assert.equal(preset.visibleSections.highlights,true);
    assert.equal(preset.sectionOrder.length,DEFAULT_DASHBOARD_ORDER.length);
  }
});
test('bounded latest previews respect tag matches, timestamps and duplicate articles',()=>{
  const older=art(1,'rss','AI older'),recent=art(6,'telegram','AI later');
  const data={rss:[older,art(5),art(4,'rss','AI middle')],telegram:[recent,{...recent,articleKey:'copy'}],youtube:[art(3,'youtube','AI video')]};
  assert.deepEqual(selectDashboardArticles(data,2,['ai']).map(x=>x.article.articleKey),[recent.articleKey,'rss:4']);
  assert.deepEqual(selectDashboardArticles(data,3,[]),[]);
  assert.equal(selectDashboardArticles(data,1)[0].article.articleKey,recent.articleKey);
  const countsOnly=summarizeTodayNews(data,new Set(),['AI'],false);
  assert.equal(countsOnly.unreadCount,5);
  assert.deepEqual(countsOnly.highlights,[]);
});
test('Oggi renders chosen grid order and only enabled modules, five highlights and separate stats',async()=>{
  const server=await createServer({server:{middlewareMode:true},appType:'custom'});
  try{
    const {TodayView}=await server.ssrLoadModule('/src/components/TodayView.tsx');
    const nop=()=>{};
    const common={articles:Array.from({length:9},(_,i)=>art(i)),telegramPosts:[art(1,'telegram','Telegram preview')],youtubeVideos:[art(2,'youtube','Video preview')],telegramChannelsCount:1,youtubeChannelsCount:1,feeds:[],feedStatuses:{},amazonProducts:[],savedArticles:[art(10,'rss','Saved preview')],readKeySet:new Set(),savedKeySet:new Set(),highlightTags:['preview'],latestDigest:null,onOpenDigest:nop,onToggleRead:nop,onArticleActions:nop,onUpdateDashboardPrefs:nop,onOpenSearch:nop,onOpenReadingStats:nop,onOpenSettings:nop,onOpenUnread:nop,onOpenFeed:nop,onOpenSources:nop,onOpenSaved:nop,onOpenAmazonProduct:nop,onOpenArticle:nop,onToggleSave:nop,onSelectSourceShortcut:nop,onRetryFeeds:nop};
    let prefs=sanitizeDashboardPrefs({sectionOrder:['highlights','unread','digest','sources'],sizes:{highlights:'compact',unread:'half',digest:'half'}});
    const markup=renderToStaticMarkup(React.createElement(TodayView,{...common,dashboardPrefs:prefs}));
    const ids=[...markup.matchAll(/data-module="([^"]+)"/g)].map(m=>m[1]);
    assert.deepEqual(ids,['highlights','unread','digest','sources']);
    assert.equal((markup.match(/<article /g)||[]).length,5);
    assert.match(markup,/data-module="unread" class="min-w-0 col-span-1"/);
    assert.match(markup,/aria-label="Apri MiaoMeteo"/);
    assert.doesNotMatch(markup,/data-module="weather"/);
    assert.equal((markup.match(/Statistiche di lettura/g)||[]).length,1);
    prefs=sanitizeDashboardPrefs({visibleSections:Object.fromEntries(DEFAULT_DASHBOARD_ORDER.map(id=>[id,true])),sizes:{youtube:'half',telegram:'compact',saved:'compact'}});
    const all=renderToStaticMarkup(React.createElement(TodayView,{...common,dashboardPrefs:prefs}));
    assert.equal((all.match(/data-module="/g)||[]).length,DEFAULT_DASHBOARD_ORDER.length);
    assert.match(all,/Saved preview/);
    assert.match(all,/MiaoMeteo/);
    assert.doesNotMatch(all,/MiaoMeteo Lite/);
    const hiddenPlatform=renderToStaticMarkup(React.createElement(TodayView,{...common,navVisibility:{telegram:false,youtube:false,amazon:false},dashboardPrefs:prefs}));
    assert.match(hiddenPlatform,/Telegram preview/);
    assert.match(hiddenPlatform,/Video preview/);
    assert.doesNotMatch(hiddenPlatform,/nascosto nelle opzioni/);
    const custom=sanitizeDashboardPrefs({...prefs,visibleSections:{...prefs.visibleSections,youtube:false,telegram:false,amazon:false}});
    const hiddenModules=renderToStaticMarkup(React.createElement(TodayView,{...common,dashboardPrefs:custom}));
    assert.doesNotMatch(hiddenModules,/data-module="(?:youtube|telegram|amazon)"/);
    const orphanPrefs=sanitizeDashboardPrefs({sectionOrder:['highlights','unread','sources'],visibleSections:{digest:false},sizes:{highlights:'compact',unread:'half',sources:'full'}});
    const orphanMarkup=renderToStaticMarkup(React.createElement(TodayView,{...common,dashboardPrefs:orphanPrefs}));
    assert.match(orphanMarkup,/data-module="unread" class="min-w-0 col-span-2"/);
  }finally{await server.close();}
});

test('Oggi prioritizes recent unread news and rotates displayed results on manual refresh',()=>{
 const now=Date.now();const news=(n,age,title)=>({...art(n,'rss',title),publishedAt:new Date(now-age*3600000).toISOString()});
 const newer=Array.from({length:11},(_,n)=>news(n+10,n,'Notizia '+n));const old=news(99,100,'AI vecchia');
 const data={rss:[old,...newer],telegram:[],youtube:[]};
 const first=summarizeTodayNews(data,new Set(),['AI']);assert.equal(first.highlights.length,5);assert.ok(first.highlights.every(x=>x.article.articleKey!==old.articleKey));
 const second=summarizeTodayNews(data,new Set(),['AI'],true,new Set(first.highlights.map(x=>x.article.link)));assert.equal(second.highlights.length,5);assert.ok(second.highlights.every(x=>!first.highlights.some(y=>y.article.articleKey===x.article.articleKey)));
});

test('Oggi has at most two ad slots spaced by two visible modules, respecting half-width pairs',()=>{
 assert.deepEqual(todayAdLayout([]).adAfter,[]);
 assert.deepEqual(todayAdLayout([false]).adAfter,[]);
 assert.deepEqual(todayAdLayout([false,false,false,false,false,false]).adAfter,[1,3]);
 assert.deepEqual(todayAdLayout([false,true,true,false,false]).adAfter,[2,4]);
 assert.deepEqual(todayAdLayout([true,true,true,true,true]).effectiveHalf,[true,true,true,true,false]);
});
