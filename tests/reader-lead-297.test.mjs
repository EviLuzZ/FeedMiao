import test from 'node:test';
import assert from 'node:assert/strict';
import {duplicatedLeadImageIndex} from '../src/lib/readerImages.ts';
test('reader drops only the duplicated leading cover',()=>{
  const hero='https://example.com/photo.jpg?width=800';
  const image={type:'image',src:'https://example.com/photo.jpg?width=1200'};
  assert.equal(duplicatedLeadImageIndex([image,{type:'paragraph'},image],hero),0);
  assert.equal(duplicatedLeadImageIndex([{type:'heading'},image],hero),1);
  assert.equal(duplicatedLeadImageIndex([{type:'paragraph'},image],hero),-1);
  assert.equal(duplicatedLeadImageIndex([{type:'image',src:'https://example.com/other.jpg'}],hero),-1);
  assert.equal(duplicatedLeadImageIndex([image],''),-1);
});
