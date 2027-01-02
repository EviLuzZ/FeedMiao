import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {readFileSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

test('Seguiti: tre schede visibili, scelta attiva, visibilità indipendente dalla vecchia preferenza',async()=>{
  const server=await createServer({server:{middlewareMode:true},appType:'custom'});
  try {
    const {SourcesHubView}=await server.ssrLoadModule('/src/components/SourcesHubView.tsx');
    const {BottomNavV2}=await server.ssrLoadModule('/src/components/BottomNavV2.tsx');
    const props={activeTab:'rss',feeds:[{id:'r',enabled:true}],feedStatuses:{},telegramCount:2,youtubeCount:3,amazonCount:1,unreadDropsCount:1,onChangeTab(){},onRetryFeeds(){},renderRss:()=> 'RSS CONTENT',renderTelegram:()=> 'TG CONTENT',renderYouTube:()=> 'YT CONTENT',renderAmazon:()=> 'AMZ CONTENT'};
    const render=p=>renderToStaticMarkup(React.createElement(SourcesHubView,{...props,...p}));
    const html=render({});
    for (const label of ['Seguiti','RSS','Telegram','YouTube']) assert.match(html,new RegExp(label));
    assert.match(html,/fm-source-tabs grid grid-cols-3/);
    assert.doesNotMatch(html,/fonti attive verificate/);
    assert.match(html,/RSS CONTENT/);
    assert.doesNotMatch(html,/TG CONTENT/);
    const legacy=render({activeTab:'amazon',navVisibility:{telegram:false,youtube:false,amazon:false}});
    assert.match(legacy,/RSS CONTENT/);
    assert.doesNotMatch(legacy,/Amazon|AMZ CONTENT/);
    for (const label of ['RSS','Telegram','YouTube']) assert.match(legacy,new RegExp('>'+label+'<'));
    assert.match(legacy,/fm-source-tabs grid grid-cols-3/);
    const nav=renderToStaticMarkup(React.createElement(BottomNavV2,{activeView:'sources',unreadAlertsCount:0,unreadDropsCount:1,onSelect(){}}));
    assert.doesNotMatch(nav,/aria-current="page"|>Seguiti</);
    assert.match(nav,/>Libri</);
    const booksNav=renderToStaticMarkup(React.createElement(BottomNavV2,{activeView:"books",unreadAlertsCount:0,onSelect(){}}));
    assert.match(booksNav,/aria-current="page"[^>]*>[\s\S]*?>Libri</);
  } finally {await server.close();}
});

test('Telegram: azioni separate, ricerca anche con un canale, modalità aggiunta e preferenze singole',async()=>{
  const server=await createServer({server:{middlewareMode:true},appType:'custom'});
  try {
    const {TelegramView}=await server.ssrLoadModule('/src/components/TelegramView.tsx');
    const {TelegramManagePanel}=await server.ssrLoadModule('/src/components/TelegramManagePanel.tsx');
    const {DEFAULT_NOTIFICATION_SETTINGS}=await server.ssrLoadModule('/src/lib/notifications.ts');
    const channel={id:'tg_example',username:'example',name:'Canale esempio',description:'',avatarUrl:'',channelUrl:'https://t.me/example',category:'Telegram',tags:['offerte'],enabled:true,showInFeed:false,addedAt:'2026-12-28T00:00:00Z'};
    const other={...channel,id:'tg_other',username:'other',name:'Altro canale'};
    const nop=()=>{};
    const common={channels:[channel],statuses:{},notificationSettings:DEFAULT_NOTIFICATION_SETTINGS,onUpdateNotificationSettings:nop,onAddChannel:nop,onUpdateChannel:nop,onRemoveChannel:nop};
    const html=renderToStaticMarkup(React.createElement(TelegramView,{...common,postsByChannel:{},loading:false,globalTags:[],savedKeySet:new Set(),onToggleSave:nop,onSummarize:nop,onExternalRead:nop,onRefreshAll:nop,onOpenPost:nop}));
    assert.match(html,/Cerca tra i canali Telegram/);
    assert.match(html,/Gestisci Canale esempio/);
    assert.match(html,/aria-label="Filtra canali Telegram: Tutti"/);
    assert.match(readFileSync('src/components/TelegramView.tsx','utf8'),/id:'paused',label:'In pausa'/);
    const render=variant=>renderToStaticMarkup(React.createElement(TelegramManagePanel,{...common,channels:[channel,other],variant,selectedChannelId:channel.id}));
    assert.match(render('add'),/Aggiungi un canale pubblico/);
    assert.doesNotMatch(render('add'),/Notifiche push Telegram|Canali collegati/);
    const one=render('channel');
    assert.match(one,/Metti in pausa/);
    assert.doesNotMatch(one,/Aggiungi tag per Canale esempio/);
    assert.match(one,/Rimuovi tag offerte/);
    assert.doesNotMatch(one,/Altro canale|Aggiungi un canale pubblico/);
    const shared=renderToStaticMarkup(React.createElement(TelegramManagePanel,{...common,variant:'add',initialChannelInput:'https://t.me/example'}));
    assert.match(shared,/value="https:\/\/t.me\/example"/);
  } finally {await server.close();}
});

test('Seguiti: ricerca compatta comune, nessun titolo duplicato e azioni conservate anche per una fonte',async()=>{
  const server=await createServer({server:{middlewareMode:true},appType:'custom'});
  try {
    const {FollowedSearch}=await server.ssrLoadModule('/src/components/FollowedSearch.tsx');
    const {SitesView}=await server.ssrLoadModule('/src/components/SitesView.tsx');
    const {YouTubeView}=await server.ssrLoadModule('/src/components/YouTubeView.tsx');
    const {TelegramView}=await server.ssrLoadModule('/src/components/TelegramView.tsx');
    const {DEFAULT_NOTIFICATION_SETTINGS}=await server.ssrLoadModule('/src/lib/notifications.ts');
    const nop=()=>{};
    const markup=(component,props)=>renderToStaticMarkup(React.createElement(component,props));
    const search={label:'Cerca',placeholder:'Cerca…',onChange:nop};
    assert.match(markup(FollowedSearch,{...search,value:''}),/aria-expanded="false"/);
    assert.doesNotMatch(markup(FollowedSearch,{...search,value:''}),/<input/);
    assert.match(markup(FollowedSearch,{...search,value:'prova'}),/aria-expanded="true"[\s\S]*?<input[^>]*value="prova"/);
    const feed={id:'r',name:'Sito esempio',url:'https://example.com/feed',siteUrl:'https://example.com',category:'Notizie',enabled:true};
    const rss=markup(SitesView,{inHub:true,feeds:[feed],feedStatuses:{},allCategories:['Notizie'],customCategories:[],onRetryAll:nop,onAddFeed:nop,onAddCustomCategory:nop,onRemoveCustomCategory:nop,onUpdateCategory:nop,onEditFeed:nop,onToggleFeed:nop,onRemoveFeed:nop});
    const yt=markup(YouTubeView,{showAppIcon:false,youtubeFeeds:[{...feed,id:'yt_example',category:'YouTube'}],statuses:{},savedKeySet:new Set(),videos:[],loading:false,loadError:null,lastUpdated:null,onRefresh:nop,onAddManualChannel:nop,onRemoveFeed:nop,onToggleFeed:nop,onRenameFeed:nop,onToggleSave:nop});
    const tg=markup(TelegramView,{showAppIcon:false,channels:[{id:'t',username:'example',name:'Canale esempio',channelUrl:'https://t.me/example',tags:[],enabled:true}],statuses:{},postsByChannel:{},loading:false,globalTags:[],savedKeySet:new Set(),notificationSettings:DEFAULT_NOTIFICATION_SETTINGS,onUpdateNotificationSettings:nop,onAddChannel:nop,onUpdateChannel:nop,onRemoveChannel:nop,onToggleSave:nop,onSummarize:nop,onExternalRead:nop,onRefreshAll:nop,onOpenPost:nop});
    for(const [html,label,action] of [[rss,'Filtra tra i tuoi siti salvati','Aggiungi sito'],[yt,'Cerca video o canali YouTube','Aggiungi canale'],[tg,'Cerca tra i canali Telegram','Aggiungi canale']]){
      assert.doesNotMatch(html,/<h1/);
      assert.match(html,new RegExp('aria-label="'+label+'"[^>]*aria-expanded="false"'));
      assert.match(html,new RegExp(action));
      assert.doesNotMatch(html,/<input[^>]*type="search"/);
    }
    assert.match(rss,/Scopri siti/);
    assert.doesNotMatch(rss,/fonti verificate/);
    assert.match(rss,/Stato fonti/);
    assert.match(rss,/aria-label="Filtra i tuoi siti per categoria: Tutti"/);
    assert.match(rss,/Altre azioni/);
    for(const html of [rss,yt,tg]) assert.equal((html.match(/data-followed-toolbar/g)||[]).length,1);
    assert.doesNotMatch(rss,/Cerca un sito o incolla un indirizzo web/);
    assert.match(yt,/Gestisci canali/);
    assert.match(tg,/Tag e notifiche/);
    assert.match(tg,/Aggiungi o gestisci tag Telegram/);
  } finally {await server.close();}
});

test('RSS: salute non verificata distinta dagli errori, refresh disabilitato durante il caricamento e menu senza duplicazioni',async()=>{
  const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
  try {
    const {SitesView}=await server.ssrLoadModule('/src/components/SitesView.tsx');
    const nop=()=>{};
    const feeds=[
      {id:'a',name:'Fonte A',url:'https://example.com/a',siteUrl:'https://example.com',category:'Notizie',enabled:true},
      {id:'b',name:'Fonte B',url:'https://example.com/b',siteUrl:'https://example.com',category:'Sport',enabled:true},
      {id:'p',name:'Fonte in pausa',url:'https://example.com/p',siteUrl:'https://example.com',category:'Sport',enabled:false},
    ];
    const render=extra=>renderToStaticMarkup(React.createElement(SitesView,{inHub:true,feeds,feedStatuses:{},allCategories:['Notizie','Sport'],customCategories:[],onRetryAll:nop,onAddFeed:nop,onAddCustomCategory:nop,onRemoveCustomCategory:nop,onUpdateCategory:nop,onEditFeed:nop,onToggleFeed:nop,onRemoveFeed:nop,...extra}));
    const pending=render({});
    assert.doesNotMatch(pending,/fonti verificate/);
    assert.match(pending,/Stato fonti/);
    assert.match(render({inHub:false}),/0\/2 fonti verificate/);
    assert.match(pending,/Comprimi tutte/); // available even with fewer than nine sources
    assert.match(pending,/hidden="" role="group" aria-label="Altre azioni"/);
    const ok=render({feedStatuses:{a:{ok:true},b:{ok:true},p:{ok:false}}});
    assert.doesNotMatch(ok,/fonti verificate/);
    assert.match(render({inHub:false,feedStatuses:{a:{ok:true},b:{ok:true},p:{ok:false}}}),/2\/2 fonti verificate/);
    assert.doesNotMatch(ok,/non ha risposto/);
    const failed=render({feedStatuses:{a:{ok:false,error:'HTTP 503'},b:{ok:true}}});
    assert.match(failed,/Fonte A» non ha risposto/);
    assert.doesNotMatch(failed,/fonti verificate/);
    assert.match(failed,/Riprova/);
    const busy=render({refreshing:true});
    assert.match(busy,/<button[^>]*disabled=""[^>]*aria-label="Aggiorna feed RSS"/);
  } finally {await server.close();}
});
