import test from 'node:test';
import assert from 'node:assert/strict';
import {sessionOrder,readPack,openInvitation} from '../docs/review/blind-set.js';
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

test('an invitation fetches only its public ID and preserves the organizer set ID',async()=>{
  const id='d1d2d3d4d5d6d7d8';
  const raw=crypto.getRandomValues(new Uint8Array(32));
  const fragment=Buffer.from(raw).toString('base64url');
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const plaintext=new Uint8Array(35).fill(0x2e);
  plaintext.set([7,8,9],32);
  const encrypted=await crypto.subtle.encrypt({
    name:'AES-GCM',iv,additionalData:new TextEncoder().encode(id)
  },key,plaintext);
  const packet=new Uint8Array([...iv,...new Uint8Array(encrypted)]);
  const request=async (url,options)=>{
    assert.equal(url,'./invitations/'+id+'.bin');
    assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.credentials,'omit');
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
    return new Response(packet);
  };
  const {pack,setId}=await openInvitation(id,fragment,request);
  assert.equal(setId,'2e'.repeat(32));
  assert.deepEqual(pack,new Uint8Array([7,8,9]));
  await assert.rejects(openInvitation('0123456789abcdef',fragment,()=>new Response(packet)));
  packet[20]^=1;
  await assert.rejects(openInvitation(id,fragment,request));
});

test('incomplete links fail locally and missing invitations never load as data',async()=>{
  const id='0123456789abcdef', fragment='A'.repeat(43);
  const unexpected=()=>assert.fail('unexpected request');
  await assert.rejects(openInvitation(id,'',unexpected),/Incomplete/);
  await assert.rejects(openInvitation('../example',fragment,unexpected),/Incomplete/);
  await assert.rejects(openInvitation(id,fragment,()=>new Response(null,{status:404})),/unavailable/);
  await assert.rejects(openInvitation(id,fragment,()=>new Response('oops')),/Invalid/);
});
