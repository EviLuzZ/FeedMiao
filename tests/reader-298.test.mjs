import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readReaderPosition,saveReaderPosition} from '../src/lib/readerPosition.ts';
import {safeYouTubeUrl} from '../src/lib/openYouTube.ts';
test('reader position stays isolated and bounded',()=>{
 const state=new Map();globalThis.localStorage={getItem:k=>state.get(k),setItem:(k,v)=>state.set(k,v)};
 saveReaderPosition('first',100);saveReaderPosition('second',230);
 assert.equal(readReaderPosition('first'),100);assert.equal(readReaderPosition('second'),230);
 for(let i=0;i<101;i++)saveReaderPosition('article'+i,i);
 assert.equal(readReaderPosition('first'),0);assert.equal(readReaderPosition('article100'),100);
});
test('YouTube links permit shorts and reject other hosts and credentials',()=>{
 assert.equal(safeYouTubeUrl('https://youtube.com/shorts/abc'),'https://youtube.com/shorts/abc');
 assert.equal(safeYouTubeUrl('https://youtube.com.evil.example/watch?v=a'),null);
 assert.equal(safeYouTubeUrl('https://user:pass@youtube.com/watch?v=a'),null);
});
test('reader toolbar is outside the scrolling content and respects safe insets',()=>{
 const source=readFileSync(new URL('../src/components/ReaderDrawer.tsx',import.meta.url),'utf8');
 assert.match(source,/data-reader-scroll className="flex-1 min-h-0 overflow-y-auto/);
 assert.match(source,/data-reader-toolbar className="shrink-0 safe-pb/);
 assert.match(source,/safe-pt shrink-0/);
});
