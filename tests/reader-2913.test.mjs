import test from 'node:test';
import assert from 'node:assert/strict';
import {extractFullArticleFromHtml} from '../server.ts';
import {normalizeLinkedText,validatedArticleLinks} from '../src/lib/readerLinks.ts';
import {imageKey,duplicatedReaderImageIndexes} from '../src/lib/readerImages.ts';
import {summarizeTodayNews,selectDashboardArticles} from '../src/lib/dashboardPrefs.ts';
import {matchArticleAgainstTags} from '../src/lib/notifications.ts';
import {encodeCloudPreferenceEnvelope,decodeCloudFeedTags,withLegacyPreferenceFallback} from '../src/lib/cloudPreferenceExtras.ts';
import {createServer} from 'vite';
test('exact anchor position, repeated words, whitespace and unsafe protocols',()=>{
 const x=normalizeLinkedText([{text:'Amazon  vende: visita '},{text:'Amazon',href:'https://example.test/a'},{text:' e  '},{text:'qui',href:'javascript:alert(1)'}]);
 assert.equal(x.text,'Amazon vende: visita Amazon e qui');
 assert.equal(x.links.length,1);assert.equal(x.links[0].start,x.text.lastIndexOf('Amazon'));
 assert.deepEqual(validatedArticleLinks(x.text,x.links),x.links);
 assert.deepEqual(validatedArticleLinks(x.text,[{text:'Amazon',href:'https://example.test/a'}]),[]);
 assert.deepEqual(validatedArticleLinks(x.text,[{...x.links[0],href:'javascript:alert(1)'}]),[]);
});
test('article extractor preserves standalone CTA, list links and image caption',()=>{
 const html='<meta property="og:image" content="https://example.test/lead.jpg"><article><h1>Titolo articolo</h1><p>Un paragrafo lungo e significativo introduce il contenuto della notizia per consentire di provare correttamente il lettore.</p><figure><img src="/lead.jpg" width="600"><figcaption>Didascalia importante</figcaption></figure><p>Amazon vende diversi prodotti, per maggiori dettagli visita <a href="/acquista">Amazon</a> e confronta le offerte disponibili.</p><p><a href="/offerta">Vedi tutte le offerte</a></p><ul><li><a href="/lista">Dettagli</a></li><li>Seconda voce con testo sufficiente.</li></ul></article>';
 const result=extractFullArticleFromHtml(html,'https://example.test/articolo');
 const p=result.blocks.find(b=>b.text?.startsWith('Amazon'));assert.equal(p.links[0].start,p.text.lastIndexOf('Amazon'));
 assert.ok(result.blocks.some(b=>b.links?.some(l=>l.href==='https://example.test/offerta')));
 assert.ok(result.blocks.some(b=>b.itemLinks?.some(ls=>ls.some(l=>l.href==='https://example.test/lista'))));
 assert.ok(result.blocks.some(b=>b.type==='image'&&b.caption==='Didascalia importante'));
});
test('preserves meaningful image variants and body photo if hero has not loaded',()=>{
 assert.notEqual(imageKey('https://example.test/img?crop=left'),imageKey('https://example.test/img?crop=right'));
 assert.notEqual(imageKey('https://example.test/img?size=one'),imageKey('https://example.test/img?size=two'));
 const blocks=[{type:'image',src:'https://example.test/cover.jpg'}];
 assert.deepEqual([...duplicatedReaderImageIndexes(blocks,'')],[]);
 assert.deepEqual([...duplicatedReaderImageIndexes(blocks,'https://example.test/cover.jpg')],[0]);
});
test('dashboard and alerts use identical keyword boundaries',()=>{
 const art={articleKey:'1',link:'https://example.test/1',title:'Vai in vacanza',excerpt:'Notizia',category:'Notizie',sourceName:'Fonte',publishedAt:'2026-12-31T08:00:00Z'};
 const sources={rss:[art],youtube:[],telegram:[]};
 assert.deepEqual(matchArticleAgainstTags(art,['AI']),[]);
 assert.equal(summarizeTodayNews(sources,new Set(),['AI']).highlights[0].keywordBoost,false);
 assert.equal(selectDashboardArticles(sources,5,['AI']).length,0);
 const ai={...art,title:'AI e tecnologia'};
 assert.equal(selectDashboardArticles({...sources,rss:[ai]},5,['AI']).length,1);
});
test('section tags round trip through owner-only cloud envelope; legacy absence and explicit clear stay distinct',async()=>{
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
 try{const {createDefaultCloudPreferences,serializePreferences,deserializePreferences}=await server.ssrLoadModule('/src/lib/cloudSync.ts');
 const prefs={...createDefaultCloudPreferences(),feedTags:['Apple','APPLE','Samsung']};
 const serialized=serializePreferences('test',prefs);
 assert.deepEqual(decodeCloudFeedTags(serialized.personalPalettesJson),['APPLE','Samsung']);
 assert.deepEqual(deserializePreferences(serialized).feedTags,['APPLE','Samsung']);
 assert.deepEqual(decodeCloudFeedTags(encodeCloudPreferenceEnvelope({feedTags:[]})),[]);
 assert.equal(decodeCloudFeedTags(encodeCloudPreferenceEnvelope({personalPalettes:{palettes:[],activeId:null}})),undefined);
 assert.deepEqual(withLegacyPreferenceFallback({}, {feedTags:['Samsung']}).feedTags,['Samsung']);
 assert.deepEqual(withLegacyPreferenceFallback({feedTags:[]}, {feedTags:['Samsung']}).feedTags,[]);
 }finally{await server.close();}
});
