import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cards,packModels} from '../art/landmarks/pack.mjs';
import {BOARD,rent} from '../dist/engine.js';
import {encodeSave,parseSave} from '../dist/storage.js';
import {readyGame} from './ready-game.mjs';

test('portfolio omits replica assets and uses generic building fallback',()=>{assert.deepEqual(cards,[]);assert.deepEqual(packModels(),{});});
test('each landmark anchor lines up with its actual tile, with only a small paired-corner adjustment',async()=>{
 const {landmarkPlacement}=await import('../dist/landmarks.js');
 const properties=BOARD.filter(t=>t.kind==='property');
 for(const t of properties)for(const crowded of [false,true]){
  const p=landmarkPlacement(t.id,crowded),axis=p.horizontal?0:1,across=1-axis;
  for(const point of [p.iso,p.flat]){
   assert.ok(Math.abs(point[axis]-p.tile[axis])<=(crowded?.38:1e-7),t.id+' along');
   assert.ok(Math.abs(point[across]-p.tile[across])>=.75&&Math.abs(point[across]-p.tile[across])<=1.15,t.id+' inward');
   assert.ok(point.every(v=>v>1&&v<10),t.id+' interior');
  }
 }
 for(const [a,b] of [[9,11],[29,31]]){
  const p=landmarkPlacement(a,true).iso,q=landmarkPlacement(b,true).iso;
  assert.ok(Math.abs((p[0]-p[1]-q[0]+q[1])*44)>30,'side-corner buildings need horizontal separation');
 }
 const kayseri=landmarkPlacement(19,false);assert.deepEqual(kayseri.tile,[.5,1.5]);assert.equal(kayseri.iso[1],1.5);
 for(const [a,b] of [[1,39],[9,11],[19,21],[29,31]]){
  const p=landmarkPlacement(a,true),q=landmarkPlacement(b,true);
  for(const v of ['iso','flat'])assert.ok(Math.hypot(p[v][0]-q[v][0],p[v][1]-q[v][1])>.48,a+' '+b+' '+v);
 }
});
