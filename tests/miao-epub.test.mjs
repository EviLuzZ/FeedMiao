import test from 'node:test';
import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
import {parseEpub,demoEpubBytes} from '../src/lib/miaoEpub.ts';
test('valid EPUB is read in spine order and converted to safe reflowable text',()=>{
 const book=parseEpub(demoEpubBytes());assert.equal(book.title,'Il viaggio di Miao');assert.equal(book.pages.length,3);assert.match(book.pages[0],/Il porto/);assert.match(book.pages[2],/La montagna/);
});
test('invalid archive and external XML entity are rejected',()=>{
 assert.throws(()=>parseEpub(Uint8Array.from([1,2,3])));
 const zip=zipSync({'META-INF/container.xml':strToU8('<!DOCTYPE container [<!ENTITY x SYSTEM "https://example.com/x">]><container/>')});assert.throws(()=>parseEpub(zip));
});
