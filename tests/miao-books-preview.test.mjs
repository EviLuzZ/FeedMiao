import test from 'node:test';
import assert from 'node:assert/strict';
import {DEMO_BOOKS,initialBookState,normalizeBookState,progressFor,setBookPage,toggleBookMark,importTextBook} from '../src/lib/miaoBooks.ts';
test('sample library contains 3 collections and original readable pages',()=>{
 assert.equal(DEMO_BOOKS.length,6);assert.equal(new Set(DEMO_BOOKS.map(b=>b.collection)).size,3);
 for(const b of DEMO_BOOKS)assert.ok(b.pages.every(p=>p.length>100));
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
