import test from 'node:test';
import assert from 'node:assert/strict';
import {duplicatedReaderImageIndexes} from '../src/lib/readerImages.ts';
test('reader deduplicates cover variants throughout article while retaining other images',()=>{
  const hero='https://example.com/photo.jpg?width=800';
  const image={type:'image',src:'https://example.com/photo.jpg?width=1200'};
  assert.deepEqual([...duplicatedReaderImageIndexes([image,{type:'paragraph'},image],hero)],[0,2]);
  assert.deepEqual([...duplicatedReaderImageIndexes([{type:'heading'},image],hero)],[1]);
  assert.deepEqual([...duplicatedReaderImageIndexes([{type:'paragraph'},image],hero)],[1]);
  assert.deepEqual([...duplicatedReaderImageIndexes([{type:'image',src:'https://example.com/other.jpg'}],hero)],[]);
  assert.deepEqual([...duplicatedReaderImageIndexes([image],'')],[]);
});
