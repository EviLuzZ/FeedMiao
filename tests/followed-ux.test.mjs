import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

test('Seguiti: quattro schede visibili, scelta attiva, visibilità indipendente dalla vecchia preferenza e salute non verificata',async()=>{
  const server=await createServer({server:{middlewareMode:true},appType:'custom'});
  try {
    const {SourcesHubView}=await server.ssrLoadModule('/src/components/SourcesHubView.tsx');
    const {BottomNavV2}=await server.ssrLoadModule('/src/components/BottomNavV2.tsx');
    const props={activeTab:'rss',feeds:[{id:'r',enabled:true}],feedStatuses:{},telegramCount:2,youtubeCount:3,amazonCount:1,unreadDropsCount:1,onChangeTab(){},onRetryFeeds(){},renderRss:()=> 'RSS CONTENT',renderTelegram:()=> 'TG CONTENT',renderYouTube:()=> 'YT CONTENT',renderAmazon:()=> 'AMZ CONTENT'};
    const render=p=>renderToStaticMarkup(React.createElement(SourcesHubView,{...props,...p}));
    const html=render({});
    for (const label of ['Seguiti','RSS','Telegram','YouTube','Amazon']) assert.match(html,new RegExp(label));
    assert.match(html,/fm-source-tabs grid grid-cols-4/);
    assert.match(html,/0 su 1 fonti attive verificate/);
    assert.match(html,/RSS CONTENT/);
    assert.doesNotMatch(html,/TG CONTENT/);
    const amazon=render({activeTab:'amazon',navVisibility:{telegram:false,youtube:false,amazon:false}});
    assert.match(amazon,/AMZ CONTENT/);
    for (const label of ['RSS','Telegram','YouTube','Amazon']) assert.match(amazon,new RegExp('>'+label+'<'));
    assert.match(amazon,/fm-source-tabs grid grid-cols-4/);
    const nav=renderToStaticMarkup(React.createElement(BottomNavV2,{activeView:'amazon',unreadAlertsCount:0,unreadDropsCount:1,onSelect(){}}));
    assert.match(nav,/aria-current="page"[\s\S]*?Seguiti/);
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
    assert.match(html,/In pausa/);
    const render=variant=>renderToStaticMarkup(React.createElement(TelegramManagePanel,{...common,channels:[channel,other],variant,selectedChannelId:channel.id}));
    assert.match(render('add'),/Aggiungi un canale pubblico/);
    assert.doesNotMatch(render('add'),/Notifiche push Telegram|Canali collegati/);
    const one=render('channel');
    assert.match(one,/Metti in pausa/);
    assert.match(one,/Aggiungi tag per Canale esempio/);
    assert.doesNotMatch(one,/Altro canale|Aggiungi un canale pubblico/);
    const shared=renderToStaticMarkup(React.createElement(TelegramManagePanel,{...common,variant:'add',initialChannelInput:'https://t.me/example'}));
    assert.match(shared,/value="https:\/\/t.me\/example"/);
  } finally {await server.close();}
});

test('Amazon: azioni separate, prezzo obiettivo anche con storico, errore e pausa visibili',async()=>{
  const server=await createServer({server:{middlewareMode:true},appType:'custom'});
  try {
    const {AmazonView}=await server.ssrLoadModule('/src/components/AmazonView.tsx');
    const p={id:'amz_test',asin:'B000000001',url:'https://www.amazon.it/dp/B000000001',domain:'amazon.it',title:'Prodotto esempio',imageUrl:'',currency:'EUR',currentPrice:80,listPrice:100,targetPrice:60,availability:'available',notifyOnAnyDrop:true,enabled:false,hasUnreadDrop:false,priceHistory:[{price:100,recordedAt:'2026-12-26T00:00:00Z',source:'auto'},{price:80,recordedAt:'2026-12-27T00:00:00Z',source:'auto'}],addedAt:'2026-12-26T00:00:00Z',lastCheckedAt:'2026-12-28T00:00:00Z',lastError:'Errore temporaneo'};
    const nop=()=>{};
    const props={products:[p],statuses:{},checkingAll:false,openedProductId:null,onSelectProduct:nop,onAddProduct:nop,onUpdateProduct:nop,onRecordManualPrice:nop,onDeletePricePoint:nop,onRemoveProduct:nop,onRefreshOne:nop,onApplyResolvedResult:nop,onRefreshAll:nop};
    const html=renderToStaticMarkup(React.createElement(AmazonView,props));
    assert.match(html,/Cerca tra i prodotti Amazon/);
    assert.match(html,/Apri prodotto: Prodotto esempio/);
    assert.match(html,/Gestisci Prodotto esempio/);
    assert.match(html,/Obiettivo:.*?60/);
    assert.match(html,/Prezzo non verificato/);
    assert.match(html,/In pausa/);
    const shared=renderToStaticMarkup(React.createElement(AmazonView,{...props,prefillUrl:'https://www.amazon.it/dp/B000000002'}));
    assert.match(shared,/value="https:\/\/www.amazon.it\/dp\/B000000002"/);
  } finally {await server.close();}
});
