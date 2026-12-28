import test from 'node:test';
import assert from 'node:assert/strict';
import {commitStateUpdate} from '../src/lib/committedState.ts';

test('price drop is computed before a batched React render, only once',()=>{
  const ref={current:[{id:'a',price:100}]};
  const queue=[];
  let drop=null, calls=0;
  commitStateUpdate(ref,prev=>{
    calls++;
    drop=prev[0].price>80?{old:prev[0].price,price:80}:null;
    return [{id:'a',price:80}];
  },next=>queue.push(next));
  assert.deepEqual(drop,{old:100,price:80});
  assert.equal(calls,1);
  assert.deepEqual(queue[0],ref.current);
});
test('consecutive updates do not overwrite each other before React renders',()=>{
  const ref={current:[]}, queue=[];
  commitStateUpdate(ref,prev=>[...prev,'first'],next=>queue.push(next));
  commitStateUpdate(ref,prev=>[...prev,'second'],next=>queue.push(next));
  commitStateUpdate(ref,prev=>prev,next=>queue.push(next));
  assert.deepEqual(ref.current,['first','second']);
  assert.deepEqual(queue,[['first'],['first','second']]);
});
