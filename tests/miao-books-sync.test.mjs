import test from 'node:test';
import assert from 'node:assert/strict';
import {initialBookState,DEMO_BOOKS,markBookOpened,toggleBookMark,setBookPage} from '../src/lib/miaoBooks.ts';
import {normalizeBooksCloud,mergeBooksPatches,diffBooks,applyBooksCloud,seedBooks} from '../src/lib/miaoBooksSync.ts';
test('book metadata merges independent bookmarks and retains removals; no file content',()=>{
 const b=DEMO_BOOKS[0];const s=markBookOpened(initialBookState(),b);
 const a=toggleBookMark(s,b,0),c=toggleBookMark(s,b,1);
 let remote=mergeBooksPatches(normalizeBooksCloud(null),[...seedBooks(s),...diffBooks(s,a),...diffBooks(s,c)]);
 assert.deepEqual(remote.books[b.id].marks,[0,1]);
 remote=mergeBooksPatches(remote,diffBooks(a,toggleBookMark(a,b,0)));
 assert.deepEqual(remote.books[b.id].marks,[1]);
 const local=applyBooksCloud(s,remote);assert.deepEqual(local.progress[b.id].marks,[1]);assert.equal(JSON.stringify(remote).includes('pages'),false);
});
test('remote metadata cannot add arbitrary books, positions clamp to known document',()=>{
 const b=DEMO_BOOKS[0],s=initialBookState();
 const r=normalizeBooksCloud({books:{[b.id]:{page:200,marks:[1,200],status:'reading'},malicious:{page:1,marks:[],status:'read'}}});
 const a=applyBooksCloud(s,r);assert.equal(a.progress[b.id].page,b.pages.length-1);assert.deepEqual(a.progress[b.id].marks,[1]);assert.equal(a.imports.length,0);assert.equal(r.books.malicious,undefined);
});
