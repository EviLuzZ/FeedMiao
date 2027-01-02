import test from 'node:test';
import assert from 'node:assert/strict';
import {DEMO_BOOKS,initialBookState,normalizeBookState,progressFor,setBookPage,toggleBookMark,importTextBook,createPdfBook,demoPdfBytes} from '../src/lib/miaoBooks.ts';
test('sample library contains 3 collections and original readable pages',()=>{
 assert.equal(DEMO_BOOKS.length,7);assert.equal(new Set(DEMO_BOOKS.map(b=>b.collection)).size,3);
 for(const b of DEMO_BOOKS.filter(b=>b.format!=='pdf'))assert.ok(b.pages.every(p=>p.length>100));
});
test('reader preferences, bookmarks and page survive normalization; positions clamp',()=>{
 const b=DEMO_BOOKS[0];let s={...initialBookState(),theme:'night',fontSize:28};
 s=setBookPage(s,b,2);s=toggleBookMark(s,b,2);
 assert.deepEqual(normalizeBookState(s),s);assert.deepEqual(progressFor(s,b),{page:2,marks:[2]});
 s=toggleBookMark(s,b,2);assert.deepEqual(progressFor(s,b).marks,[]);
 assert.equal(progressFor(setBookPage(s,b,999),b).page,2);
 assert.equal(normalizeBookState({fontSize:100,theme:'bad'}).fontSize,32);
});
test('local text imports preserve content, sanitize positions, reject oversize',()=>{
 const id='txt-00000000-0000-4000-8000-000000000001';
 const book=importTextBook('Test','Hello world '.repeat(400),id);
 assert.ok(book.pages.length>1);assert.ok(book.pages.every(p=>p.length<=4000));
 assert.deepEqual(normalizeBookState({...initialBookState(),imports:[book]}).imports,[book]);
 assert.throws(()=>importTextBook('Test','x'.repeat(400001),id));
 assert.throws(()=>importTextBook('Test','',id));
});

test('PDF metadata, reading mode and zoom survive local state normalization',()=>{
 const b=createPdfBook('PDF','pdf-00000000-0000-4000-8000-000000000001',12);
 let s={...initialBookState(),imports:[b],mode:'scroll',pdfZoom:150};
 s=setBookPage(s,b,7);s=toggleBookMark(s,b,7);
 assert.deepEqual(normalizeBookState(s),s);
 assert.throws(()=>createPdfBook('PDF',b.id,301));
 assert.equal(normalizeBookState({mode:'x',pdfZoom:999}).mode,'page');
});
test('demo PDF contains three pages and a correct xref',()=>{
 const text=new TextDecoder().decode(demoPdfBytes());
 assert.match(text,/^%PDF-1\.4/);assert.match(text,/\/Count 3/);
 const offset=Number(text.match(/startxref\n(\d+)/)[1]);assert.equal(text.slice(offset,offset+4),'xref');
});
