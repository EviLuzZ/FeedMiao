import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { parseAmazonOfferPrice, parseAmazonSplitPrice } from '../src/lib/amazonOfferPrice.ts';
import { parseAmazonProductHtmlServer } from '../server.ts';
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

test('scraped amount accepts localized single prices, rejects ranges, installment and unit values',()=>{
  for(const [value,expected] of [['69,29 €',69.29],['€1.299,99',1299.99],['$1,299.99',1299.99],['1\u202f299,99 EUR',1299.99],['¥1,299',1299]]) assert.equal(parseAmazonOfferPrice(value),expected);
  for(const value of ['69,29 € / mese','69,29 € (5,77 € / mese)','10 - 20 €','-10 €','10,00,00','€ 0','69,29 € / unità','69,29 € 80,00 €']) assert.equal(parseAmazonOfferPrice(value),null);
  assert.equal(parseAmazonSplitPrice('69,','29'),69.29);
  assert.equal(parseAmazonSplitPrice('69,',''),null);
});

test('Amazon mobile buy box uses current total, not unit or unrelated recommendation',()=>{
  const url='https://www.amazon.it/dp/B012345678';
  const page='<span id="productTitle">Prodotto di prova</span><div id="corePriceDisplay_mobile_feature_div"><span class="a-price pricePerUnit"><span class="a-offscreen">5,77 €</span></span><span class="a-price a-text-price"><span class="a-offscreen">99,99 €</span></span><span class="a-price priceToPay"><span class="a-offscreen">69,29 €</span></span></div><div class="a-price"><span class="a-offscreen">1,00 €</span></div>';
  assert.equal(parseAmazonProductHtmlServer(page,url,200).price,69.29);
  const unreadable=page.replace('69,29 €','69,29 € / mese');
  assert.equal(parseAmazonProductHtmlServer(unreadable,url,200).price,null);
  const partial='<span id="productTitle">Prodotto</span><div id="qualifiedBuyBox"><span class="a-price priceToPay"><span class="a-price-whole">69,</span></span></div>';
  assert.equal(parseAmazonProductHtmlServer(partial,url,200).price,null);
  const complete=partial.replace('69,</span>','69,</span><span class="a-price-fraction">29</span>');
  assert.equal(parseAmazonProductHtmlServer(complete,url,200).price,69.29);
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
