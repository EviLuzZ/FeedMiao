import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { RequestBackoff, BackoffError } from '../src/lib/requestBackoff.ts';

test('main destinations share a single stable icon and heading baseline', async () => {
  const server=await createServer({server:{middlewareMode:true},appType:'custom'});
  try {
    const {MainSectionHeader}=await server.ssrLoadModule('/src/components/MainSectionHeader.tsx');
    const pages=[['TodayView','Oggi'],['UnifiedFeedView','Feed'],['SourcesHubView','Seguiti'],['SavedView','Salvati'],['NotificationsView','Avvisi'],['SettingsView','Opzioni']];
    let baseline;
    for(const [view,title] of pages){
      const source=readFileSync('src/components/'+view+'.tsx','utf8');
      assert.ok(source.includes('<MainSectionHeader title="'+title+'"'));
      const html=renderToStaticMarkup(React.createElement(MainSectionHeader,{title,actions:React.createElement('button',null,'Azione')}));
      assert.match(html,/data-main-section-header/);
      if(title==='Oggi'){assert.match(html,/<img src="\/brand\/logo-light\.webp" width="44" height="44"/);assert.match(html,/\/brand\/logo-dark\.webp/);}else {assert.match(html,/fm-miaoicon w-11 h-11/);assert.match(html,/<img width="44" height="44" src="\/miaoicons\//);}
      const classes=html.match(/<h1 class="([^"]+)"/)[1];
      baseline??=classes;assert.equal(classes,baseline);
      // Do not reintroduce a clipping single-line box: descenders need vertical room.
      assert.match(classes,/leading-\[1\.3\]/);
      assert.match(classes,/py-\[2px\]/);
      assert.match(classes,/overflow-visible/);
      assert.doesNotMatch(classes,/\b(?:truncate|leading-none|overflow-hidden|text-ellipsis)\b/);
      assert.match(html,/<header[^>]+class="[^"]*flex-wrap/);
    }
  }finally{await server.close();}
});

test('semantic price failures and explicit blocks establish bounded cooldown without inventing HTTP errors',()=>{
  let now=0;
  const backoff=new RequestBackoff(()=>now,()=>0);
  backoff.failure('price',new Error('Prezzo non leggibile'));
  assert.throws(()=>backoff.assertReady('price'),e=>e instanceof BackoffError&&e.remainingMs===60000);
  backoff.failure('blocked',new Error('Verifica di sicurezza Amazon'));
  assert.throws(()=>backoff.assertReady('blocked'),e=>e instanceof BackoffError&&e.remainingMs===300000);
  now=60000;backoff.assertReady('price');
  backoff.failure('price',new Error('Prezzo non leggibile'));
  assert.throws(()=>backoff.assertReady('price'),e=>e.remainingMs===120000);
  backoff.success('price');backoff.assertReady('price');
});
