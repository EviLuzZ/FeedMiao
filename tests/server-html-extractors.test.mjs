import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHtmlSafe } from '../src/lib/serverHtmlBudget.ts';
import { extractFullArticleFromHtml, extractItemContentAndImage, parseAmazonProductHtmlServer, parseTelegramChannelHtmlServer } from '../server.ts';

test('selection preserves nested order, attributes, raw JSON, clone isolation, closest and text replacement',()=>{
  const $=loadHtmlSafe('<main><div class="outer"><a href="/news">A &amp; B<br>line</a><a href="/next">Next</a></div></main><script type="application/ld+json">{"a":"<tag>"}</script>');
  assert.equal($('main .outer a[href]').length,2);
  assert.equal($('a').first().closest('main').children('.outer').length,1);
  assert.equal($('a').first().attr('href'),'/news');
  const cloned=$('a').first().clone();cloned.find('br').replaceWith('\n');
  assert.equal(cloned.text(),'A & B\nline');
  assert.equal($('a').first().text(),'A & Bline');
  assert.equal($('script[type="application/ld+json"]').contents().text(),'{"a":"<tag>"}');
  $('main .outer a').first().remove();
  assert.equal($('a').text(),'Next');
});
test('RSS excerpt and lazy image extraction decode HTML and exclude scripts',()=>{
  const data=extractItemContentAndImage({content:'<p>Questo è un articolo di prova sufficientemente lungo per il test.</p><script>noise</script><img data-src="/image.jpg" width="640" height="360">'},'https://example.com/news');
  assert.equal(data.imageUrl,'https://example.com/image.jpg');
  assert.equal(data.paragraphs[0],'Questo è un articolo di prova sufficientemente lungo per il test.');
  assert.ok(!data.excerpt.includes('noise'));
});
test('full article extractor keeps title, headings, paragraphs, image and removes surrounding navigation',()=>{
  const p1='Questo è il primo paragrafo del nostro articolo di prova, con informazioni sufficienti per il riconoscimento del testo.';
  const p2='Questo è il secondo paragrafo del nostro articolo di prova, con altre informazioni che aiutano a verificare la selezione.';
  const html='<meta property="og:title" content="Titolo di prova"><meta name="author" content="Autore"><nav>Navigation noise</nav><article><h2>Sottotitolo</h2><p>'+p1+'</p><p>'+p2+'</p><figure><img src="/photo.jpg" width="600" height="400"><figcaption>Didascalia</figcaption></figure></article>';
  const result=extractFullArticleFromHtml(html,'https://example.com/news');
  assert.equal(result.title,'Titolo di prova');
  assert.equal(result.author,'Autore');
  assert.equal(result.source,'full');
  assert.deepEqual(result.blocks.filter(b=>b.type==='paragraph').map(b=>b.text),[p1,p2]);
  assert.ok(result.blocks.some(b=>b.type==='heading'&&b.text==='Sottotitolo'));
  assert.ok(result.blocks.some(b=>b.type==='image'&&b.src==='https://example.com/photo.jpg'));
});
test('Telegram extractor retains post identity, line breaks, metadata and photo',()=>{
  const html='<div class="tgme_channel_info_header_title">Canale di prova</div><div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="testchannel/42"><div class="tgme_widget_message_text">Prima riga<br>Seconda riga</div><a class="tgme_widget_message_photo_wrap" style="background-image:url(https://example.com/photo.jpg)"></a><a class="tgme_widget_message_date"><time datetime="2026-12-28T10:00:00Z">10</time></a></div></div>';
  const result=parseTelegramChannelHtmlServer(html,'testchannel','Notizie');
  assert.equal(result.title,'Canale di prova');
  assert.equal(result.articles.length,1);
  assert.deepEqual(result.articles[0].paragraphs,['Prima riga','Seconda riga']);
  assert.equal(result.articles[0].link,'https://t.me/testchannel/42');
  assert.equal(result.articles[0].imageUrl,'https://example.com/photo.jpg');
});
test('Amazon extractor chooses active price, availability and product image; 503 stays blocked',()=>{
  const url='https://www.amazon.it/dp/B012345678';
  const html='<span id="productTitle">Prodotto di prova</span><img id="landingImage" src="https://example.com/product.jpg"><div id="corePriceDisplay_desktop_feature_div"><span class="a-price a-text-price"><span class="a-offscreen">39,99 €</span></span><span class="a-price"><span class="a-offscreen">19,99 €</span></span></div><div id="availability">Disponibile</div>';
  const result=parseAmazonProductHtmlServer(html,url,200);
  assert.equal(result.ok,true);assert.equal(result.price,19.99);
  assert.equal(result.listPrice,39.99);assert.equal(result.availability,'available');
  assert.equal(result.imageUrl,'https://example.com/product.jpg');
  const blocked=parseAmazonProductHtmlServer('<p>Service unavailable</p>',url,503);
  assert.equal(blocked.ok,false);assert.equal(blocked.blocked,true);assert.equal(blocked.price,null);
});
test('article body wins over surrounding ANSA-style promotions and preserves gallery images',()=>{
  const text='Questa è una notizia editoriale che contiene informazioni utili e dettagliate per il lettore. '.repeat(5);
  const html='<main><section class="newsroom"><a href="/newsroom"><img src="/promo.jpg"><h2>ANSA Newsroom</h2></a></section><article><div class="article-body"><p>'+text+'</p><figure><img src="/first.jpg" width="600"><img src="/second.jpg" width="600"><figcaption>Galleria</figcaption></figure><p>'+text+'</p><aside class="relatedNews"><img src="/unrelated.jpg"><h3>Notizie correlate</h3></aside></div></article><section class="related-news"><img src="/other.jpg"></section></main>';
  const result=extractFullArticleFromHtml(html,'https://example.com/news');
  assert.deepEqual(result.blocks.filter(b=>b.type==='image').map(b=>b.src),['https://example.com/first.jpg','https://example.com/second.jpg']);
  assert.ok(result.blocks.some(b=>b.type==='paragraph'&&b.text.includes('notizia editoriale')));
});
