import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const file=new URL('../src/okey/core.mjs',import.meta.url);
const get=async()=>{assert.ok(existsSync(file),'Missing local Okey engines');return import(file)};
const tile=(id,n,c=0,w=false)=>({id,n,c,w});
test('101 deals 22/21 and only a draw/discard advances the seat',async()=>{
 const {make101,stock101,discard101}=await get();
 const s=make101(()=>.4);assert.deepEqual(s.seats.map(x=>x.hand.length),[22,21,21,21]);
 assert.ok(stock101(s));assert.equal(discard101(s,s.seats[0].hand[0].id),null);
 assert.equal(s.turn,1);assert.ok(discard101(s,s.seats[1].hand[0].id));assert.equal(stock101(s),null);
});
test('101 recognizes a set with joker and rejects 12–13–1 and duplicate-color sets',async()=>{
 const {meld101}=await get();
 assert.equal(meld101([tile(1,7),tile(2,0,-1,true),tile(3,9)]).value,24);
 assert.equal(meld101([tile(1,12),tile(2,13),tile(3,1)]),null);
 assert.equal(meld101([tile(1,9),tile(2,9),tile(3,9,1)]),null);
});
test('101 rejects a sub-101 opening atomically and accepts 5 pairs',async()=>{
 const {make101,lay101}=await get();const s=make101();
 const pairs=Array.from({length:5},(_,i)=>[tile(2*i,i+1,1),tile(2*i+1,i+1,1)]);
 s.seats[0].hand=[...pairs.flat(),tile(99,13,2)]; const before=s.seats[0].hand.slice();
 assert.ok(lay101(s,[[0,2,4]],'meld'));assert.deepEqual(s.seats[0].hand,before);
 assert.equal(lay101(s,pairs.map(p=>p.map(t=>t.id)),'pairs'),null);assert.equal(s.seats[0].open,'pairs');
 assert.equal(s.seats[0].hand.length,1);
});
test('101 side pick must be used and can be returned without a tile leak',async()=>{
 const {make101,discard101,take101,return101}=await get();const s=make101();const id=s.seats[0].hand[0].id;
 discard101(s,id);assert.equal(take101(s),null);assert.ok(discard101(s,s.seats[1].hand[0].id));
 assert.equal(return101(s),null);assert.equal(s.discards[0].at(-1).id,id);assert.equal(s.phase,'draw');assert.equal(s.seats[1].hand.length,21);
});
test('Sütun board deals 6/4/3 columns, matching ignores color, ejected bottom is public',async()=>{
 const {makeColumn,placesColumn,putColumn}=await get();
 for(const [n,k] of [[2,6],[3,4],[4,3]]){const s=makeColumn(n,()=>.8);assert.equal(s.seats[0].length,k);assert.equal(s.seats[0][0].closed.length,4)}
 const s=makeColumn(2,()=>.25);const bottom=s.seats[0][0].closed.at(-1);
 assert.equal(putColumn(s,0),null);assert.equal(s.current,bottom);
 s.current={id:999,n:s.seats[0][0].n,c:3};
 assert.deepEqual(placesColumn(s),[0]);assert.ok(putColumn(s,1));
});
test('Sütun passes a tile, then swaps with stock without losing a tile',async()=>{
 const {makeColumn,passColumn}=await get();const s=makeColumn(2,()=>.25);const old=s.current,next=s.stock[0];
 for(const row of s.seats) for(const c of row)c.n=old.n===1?2:1;
 assert.equal(passColumn(s),null);assert.equal(s.current,old);assert.equal(s.turn,1);
 assert.equal(passColumn(s),null);assert.equal(s.current,next);assert.equal(s.stock.at(-1),old);assert.equal(s.rescues,1);
});
function prng(seed){let x=seed;return ()=>((x=(Math.imul(x,1664525)+1013904223)>>>0)/4294967296)}
test('100 bot 101 hands finish without losing or duplicating tiles',async()=>{
 const {make101,bot101}=await get();
 for(let seed=1;seed<=100;seed++){
  const s=make101(prng(seed));
  for(let a=0;a<90&&!s.end;a++)bot101(s);
  assert.ok(s.end,'101 hand did not end: '+seed);
  const tiles=[s.indicator,...s.stock,...s.discards.flat(),...s.table.flatMap(m=>m.slots.map(x=>x.t)),...s.seats.flatMap(x=>x.hand)];
  assert.equal(tiles.length,106);assert.equal(new Set(tiles.map(x=>x.id)).size,106);
  if(s.end.winner!==null)assert.equal(s.seats[s.end.winner].hand.length,0);
 }
});
test('300 column hands finish or declare a draw without losing a tile',async()=>{
 const {makeColumn,placesColumn,putColumn,passColumn}=await get();
 let wins=0;
 for(const n of [2,3,4])for(let seed=1;seed<=100;seed++){
  const s=makeColumn(n,prng(seed));
  for(let a=0;a<1500&&!s.end;a++){const [i]=placesColumn(s);assert.equal(i===undefined?passColumn(s):putColumn(s,i),null)}
  assert.ok(s.end,'Column hand did not end: '+n+'/'+seed);
  const tiles=[s.current,...s.stock,...s.seats.flat().flatMap(c=>[...c.open,...c.closed])];
  assert.equal(tiles.length,104);assert.equal(new Set(tiles.map(x=>x.id)).size,104);
  if(s.end.winner!==null){wins++;assert.ok(s.seats[s.end.winner].every(c=>c.open.length===4))}
 }
 assert.ok(wins>=270);
});
test('101 four tops, window ownership, return and stock preserve every stone',async()=>{
 const {make101,discard101,stock101,take101,return101}=await get();
 const {tileView}=await import('../src/okey/online.mjs');
 const s=make101(),ids=[];
 for(let i=0;i<5;i++){
  if(i)assert.equal(stock101(s),null);
  const id=s.seats[s.turn].hand[0].id;ids.push(id);
  assert.equal(discard101(s,id),null);
 }
 const view=tileView(s,'okey',1);
 assert.deepEqual(view.discards.flat().map(t=>t.id),[ids[4],...ids.slice(1,4)]);
 assert.equal(view.playable,ids[4]);
 assert.equal(tileView(s,'okey',0).playable,null);
 for(const wrong of [ids[0],ids[2]]){
  assert.ok(take101({...s,playable:wrong}));
 }
 assert.equal(take101(s),null);
 assert.equal(s.discards[0].at(-1).id,ids[0]);
 assert.equal(s.playable,null);
 assert.equal(tileView(s,'okey',0).side,null);
 assert.equal(return101(s),null);
 assert.equal(s.playable,ids[4]);
 assert.equal(s.discards[0].at(-1).id,ids[4]);
 assert.equal(stock101(s),null);assert.equal(s.playable,null);assert.ok(take101(s));
 const all=[s.indicator,...s.stock,...s.discards.flat(),...s.seats.flatMap(p=>p.hand)];
 assert.equal(all.length,106);assert.equal(new Set(all.map(t=>t.id)).size,106);
});
test('red 13 wraps to red 1 with two distinct fake jokers',async()=>{
 const {make101}=await get();
 const s=make101((()=>{let n=106;return ()=>--n===50?0:.99999})());
 assert.deepEqual([s.indicator.c,s.indicator.n],[1,13]);
 assert.deepEqual(s.joker,{c:1,n:1});
 const tiles=[...s.stock,...s.seats.flatMap(p=>p.hand)];
 assert.equal(tiles.filter(t=>t.w&&!t.f).length,2);
 assert.equal(tiles.filter(t=>t.f&&!t.w).length,2);
});
