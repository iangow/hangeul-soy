import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionOrder,readPack} from '../docs/review/blind-set.js';
import {syllables,pairList} from '../docs/review/data.js';

const items=syllables.flatMap((g,i)=>['a','b'].map(source=>({
  id:source+i, block:i, choices:pairList.find(pair=>pair.includes(g))
})));

test('each short review matches five targets across sources and hides their identity',()=>{
  for (let i=0;i<100;i++) {
    const order=sessionOrder(items);
    assert.equal(order.length,10);
    assert.equal(new Set(order.map(t=>t.id)).size,10);
    assert.equal(new Set(order.map(t=>t.pair)).size,5);
    for (const [index,item] of order.entries()) {
      assert.deepEqual(Object.keys(item).sort(),['id','options','pair']);
      assert.deepEqual([...item.options].sort(),[...item.pair].sort());
      assert.ok(order.some(t=>t.id!==item.id && t.id.slice(1)===item.id.slice(1)));
      assert.ok(!order.slice(Math.max(0,index-2),index).some(t=>t.pair===item.pair));
    }
  }
});

test('incomplete blocks and ZIP files containing private review metadata are rejected',()=>{
  assert.throws(()=>sessionOrder(items.slice(1)),/Unbalanced/);
  assert.throws(()=>readPack(new Uint8Array(0),{unzipSync:(_,opts)=>opts.filter({
    compression:0,originalSize:100,size:100,name:'review.json'
  })}),/Entry/);
});
