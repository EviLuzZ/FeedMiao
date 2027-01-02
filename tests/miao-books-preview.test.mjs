import test from 'node:test';
import assert from 'node:assert/strict';
import {DEMO_BOOKS,initialBookState,normalizeBookState,progressFor,setBookPage,toggleBookMark,importTextBook,createPdfBook,demoPdfBytes,createEpubBook,readingGesture,pdfTextFromItems,splitReflowText,booksGuideSeen,completeBooksGuide,bookStatus,markBookOpened,advanceBookPage,setBookStatus,bookPercent,selectLibraryBooks,editImportedBook,deleteImportedBook} from '../src/lib/miaoBooks.ts';
test('new library is empty and old demo progress is discarded without touching personal books',()=>{
 const old=DEMO_BOOKS[0],personal=createPdfBook('Personale','pdf-00000000-0000-4000-8000-000000000001',3);
 const state=normalizeBookState({...initialBookState(),imports:[personal],progress:{[old.id]:{page:1,marks:[1]},[personal.id]:{page:2,marks:[2]}}});
 assert.equal(selectLibraryBooks(initialBookState(),'all','',null,'recent').length,0);
 assert.deepEqual(selectLibraryBooks(state,'all','',null,'recent'),[personal]);
 assert.equal(state.progress[old.id],undefined);
 assert.deepEqual(progressFor(state,personal),{page:2,marks:[2]});
});
test('reader preferences, bookmarks and page survive normalization; positions clamp',()=>{
 const b=createPdfBook('Personale','pdf-00000000-0000-4000-8000-000000000001',3);let s={...initialBookState(),imports:[b],theme:'night',fontSize:28};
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
 let s={...initialBookState(),imports:[b],mode:'scroll',pdfZoom:100};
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

test('EPUB progress and PDF text mode normalize with safe font-only settings',()=>{
 const b=createEpubBook('Ebook','epub-00000000-0000-4000-8000-000000000001',3);
 let s={...initialBookState(),imports:[b],mode:'scroll',pdfLayout:'text',fontSize:30};s=setBookPage(s,b,2);
 assert.deepEqual(normalizeBookState(s),s);assert.equal(normalizeBookState({pdfZoom:200}).pdfZoom,100);
});
test('reading tap is distinct from vertical scrolling and horizontal page turn',()=>{
 const tap={dx:0,dy:0,maxMovement:1,durationMs:120,scrollDelta:0};
 assert.equal(readingGesture(tap,'scroll'),'tap');
 assert.equal(readingGesture({...tap,dy:100,maxMovement:100},'scroll'),'none');
 assert.equal(readingGesture({...tap,scrollDelta:20},'page'),'none');
 assert.equal(readingGesture({...tap,dx:-120,maxMovement:120},'page'),'next');
 assert.equal(readingGesture({...tap,dx:-120,maxMovement:120},'scroll'),'none');
 assert.equal(readingGesture({...tap,durationMs:500},'page'),'none');
 assert.equal(readingGesture({...tap,cancelled:true},'page'),'none');
});
test('PDF text recomposes layout lines and splits text within bounds',()=>{
 assert.equal(pdfTextFromItems([{str:'Prima riga',hasEOL:true},{str:'seconda riga',hasEOL:true}]),'Prima riga seconda riga');
 const pages=splitReflowText('Parola '.repeat(1300));assert.ok(pages.every(p=>p.length<=1600));assert.ok(pages.length>1);
});

test('MiaoBooks guide is shown until dismissed; completion persists without changing books',()=>{
 const cache=new Map();const storage={getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v)};
 assert.equal(booksGuideSeen(storage),false);completeBooksGuide(storage);assert.equal(booksGuideSeen(storage),true);
 assert.equal(booksGuideSeen({getItem(){throw Error('blocked');}}),false);
 assert.doesNotThrow(()=>completeBooksGuide({setItem(){throw Error('blocked');}}));
});

test('library status filters keep progress and bookmarks through manual and automatic transitions',()=>{
 const b=createPdfBook('Personale','pdf-00000000-0000-4000-8000-000000000001',3);let s={...initialBookState(),imports:[b]};
 assert.equal(bookStatus(s,b),'unread');assert.equal(bookPercent(s,b),0);
 s=markBookOpened(s,b);assert.equal(bookStatus(s,b),'reading');assert.ok(bookPercent(s,b)>0);
 assert.deepEqual(selectLibraryBooks(s,'reading','','' ,'title').map(x=>x.id),[b.id]);
 s=advanceBookPage(s,b,b.pages.length-1);assert.equal(bookStatus(s,b),'read');assert.equal(bookPercent(s,b),100);
 s=toggleBookMark(s,b,1);s=setBookStatus(s,b,'unread');assert.equal(bookStatus(s,b),'unread');assert.equal(progressFor(s,b).page,b.pages.length-1);assert.deepEqual(progressFor(s,b).marks,[1]);assert.deepEqual(normalizeBookState(s),s);
});
test('imported collections, title search and deletion preserve other books',()=>{
 const a=createPdfBook('Zeta','pdf-00000000-0000-4000-8000-000000000001',5),b=createEpubBook('Alfa','epub-00000000-0000-4000-8000-000000000002',3);
 let s={...initialBookState(),imports:[a,b]};
 s=editImportedBook(s,a.id,'Rivista','Periodici');assert.deepEqual(normalizeBookState(s),s);
 assert.deepEqual(selectLibraryBooks(s,'all','rivista','Periodici','title').map(x=>x.id),[a.id]);
 s=setBookStatus(s,a,'read');s=deleteImportedBook(s,a.id);assert.equal(s.progress[a.id],undefined);assert.deepEqual(s.imports,[b]);
});
