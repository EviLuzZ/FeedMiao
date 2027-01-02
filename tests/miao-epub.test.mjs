import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
import {parseEpub,demoEpubBytes,extractEpubCover} from '../src/lib/miaoEpub.ts';
test('valid EPUB is read in spine order and converted to safe reflowable text',()=>{
 const book=parseEpub(demoEpubBytes());assert.equal(book.title,'Il viaggio di Miao');assert.equal(book.pages.length,3);assert.match(book.pages[0],/Il porto/);assert.match(book.pages[2],/La montagna/);
});
test('invalid archive and external XML entity are rejected',()=>{
 assert.throws(()=>parseEpub(Uint8Array.from([1,2,3])));
 const zip=zipSync({'META-INF/container.xml':strToU8('<!DOCTYPE container [<!ENTITY x SYSTEM "https://example.com/x">]><container/>')});assert.throws(()=>parseEpub(zip));
});

test('EPUB cover extraction handles EPUB 3 and EPUB 2, rejecting active or false image types',()=>{
 const png=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0uAAAAAASUVORK5CYII=','base64'));
 function fixture(meta,props,href='cover.png',data=png){
  return zipSync({'META-INF/container.xml':strToU8('<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>'),'OPS/book.opf':strToU8('<package><metadata>'+meta+'</metadata><manifest><item id="c" href="'+href+'" media-type="image/png" '+props+'/></manifest></package>'),'OPS/cover.png':data});
 }
 for(const [meta,props] of [['','properties="cover-image"'],['<meta name="cover" content="c"/>','']]){
  const c=extractEpubCover(fixture(meta,props));assert.equal(c?.mime,'image/png');assert.deepEqual(c?.bytes,png);
 }
 assert.equal(extractEpubCover(fixture('','properties="cover-image"','cover.png',strToU8('<svg/>'))),null);
 assert.equal(extractEpubCover(fixture('','properties="cover-image"','https://invalid.example/cover.png')),null);
 assert.equal(extractEpubCover(demoEpubBytes()),null);
});
